"use server";

import { randomBytes } from "node:crypto";
import { GROUP_MAX, GUEST_FIELDS, checkGuest, checkinCode, type GuestDraft, type GuestForm } from "@/lib/checkin";
import { toHotelDateTimeValue } from "@/lib/datetime";
import { db, failed, ok, record, refuse, revalidateApp } from "@/lib/server/actions-kit";
import { stale, stillAs } from "@/lib/server/clash";
import { loadHotel } from "@/lib/server/hotel";
import { deny } from "@/lib/server/session";

const CHECK_FIELDS = "Certains champs sont à compléter.";
const REFUSED: Record<string, string> = {
  room_gone: "Cette chambre a été supprimée entre-temps.",
  room_out: "Cette chambre est hors service : elle ne reçoit pas de client.",
  room_changed: "Cette chambre vient de changer d’état. Vérifiez-la avant d’enregistrer l’arrivée.",
  guests_changed: "Cette fiche a déjà été traitée par un collègue.",
};

const isIds = (ids: unknown): ids is number[] => Array.isArray(ids) && ids.length > 0 && ids.length <= GROUP_MAX && ids.every((id) => Number.isSafeInteger(id) && id > 0);

export async function addGuest(draft: GuestDraft) {
  const denied = await deny("guests.checkin");
  if (denied) return denied;
  const checked = checkGuest(draft, toHotelDateTimeValue(new Date()).slice(0, 10));
  if ("problems" in checked) return { ...refuse(CHECK_FIELDS), problems: checked.problems };
  const { data, error } = await (await db()).from("guest_checkins").insert({ ...checked.form, source: "reception" }).select("id").single();
  if (error) return failed("add a guest", error);
  revalidateApp();
  return ok({ id: data.id as number });
}

export async function guestSignature(id: number) {
  const denied = await deny("guests.checkin");
  if (denied) return denied;
  if (!Number.isSafeInteger(id)) return refuse("Fiche introuvable.");
  const { data, error } = await (await db()).from("guest_checkins").select("signature").eq("id", id).maybeSingle();
  if (error) return failed("read a guest's signature", error);
  return ok({ signature: (data?.signature as string | null | undefined) ?? null });
}

export async function correctGuest(id: number, draft: GuestDraft, seen: GuestForm) {
  const denied = await deny("guests.checkin");
  if (denied) return denied;
  if (!Number.isSafeInteger(id) || typeof seen !== "object" || seen === null) return refuse("Fiche introuvable.");
  const checked = checkGuest(draft, toHotelDateTimeValue(new Date()).slice(0, 10));
  if ("problems" in checked) return { ...refuse(CHECK_FIELDS), problems: checked.problems };
  const before = Object.fromEntries(GUEST_FIELDS.map((f) => [f, seen[f]]));
  const { data, error } = await stillAs((await db()).from("guest_checkins").update(checked.form).eq("id", id), before).select("id");
  if (error) return failed("correct a guest form", error);
  if (!data?.length) return stale("Cette fiche a été modifiée entre-temps. Rien n’a été enregistré : voici sa version à jour.");
  revalidateApp();
  return ok();
}

export async function checkInGuests(ids: number[], roomId: number, join: boolean) {
  const denied = (await deny("guests.checkin")) ?? (await deny("rooms.stay"));
  if (denied) return denied;
  if (!isIds(ids) || !Number.isSafeInteger(roomId) || typeof join !== "boolean") return refuse("Arrivée non valide.");
  const { data, error } = await (await db()).rpc("check_in_guests", { p_ids: ids, p_room: roomId, p_join: join });
  if (error) return failed("check guests in", error);
  if (data !== "done") return stale(REFUSED[String(data)] ?? "L’arrivée n’a pas été enregistrée.");
  await record("room.checkin", roomId, { guests: ids.length });
  revalidateApp();
  return ok();
}

export async function dismissGuests(ids: number[], dismissed: boolean) {
  const denied = await deny("guests.checkin");
  if (denied) return denied;
  if (!isIds(ids) || typeof dismissed !== "boolean") return refuse("Fiche introuvable.");
  const { data, error } = await (await db()).rpc("set_guest_checkin_dismissed", { p_ids: ids, p_dismissed: dismissed });
  if (error) return failed("dismiss a guest form", error);
  if (!data) return stale(REFUSED.guests_changed);
  revalidateApp();
  return ok();
}

export async function setGuestFormOpen(open: boolean, seen: string | null) {
  const denied = await deny("hotel.manage");
  if (denied) return denied;
  if (typeof open !== "boolean" || (seen !== null && typeof seen !== "string")) return refuse("Formulaire non valide.");
  const hotel = await loadHotel();
  const code = open ? checkinCode(randomBytes(20)) : null;
  const { data, error } = await stillAs((await db()).from("hotels").update({ checkin_code: code }).eq("id", hotel.id), { checkin_code: seen }).select("id");
  if (error) return failed("open or close the guest form", error);
  if (!data?.length) return stale("Le formulaire a été changé entre-temps. Voici son état à jour.");
  await record("hotel.checkin", hotel.id, { open });
  revalidateApp();
  return ok();
}
