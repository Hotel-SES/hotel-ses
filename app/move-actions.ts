"use server";

import { MOVE_REFUSED, causeProblem, tidyCause } from "@/lib/room-moves";
import { db, failed, ok, record, refuse, revalidateApp } from "@/lib/server/actions-kit";
import { stale } from "@/lib/server/clash";
import { notifyGuestServicesMoved, notifyRoomVacated } from "@/lib/server/notify";
import { deny } from "@/lib/server/session";

export async function moveGuests(input: { from: number; to: number; cause: string; used: boolean }) {
  const denied = await deny("rooms.stay");
  if (denied) return denied;
  const { from, to, cause, used } = input ?? {};
  if (!Number.isSafeInteger(from) || !Number.isSafeInteger(to) || from === to || typeof cause !== "string" || typeof used !== "boolean") return refuse("Délogement non valide.");
  const problem = causeProblem(cause);
  if (problem) return refuse(problem);
  const supabase = await db();
  const { data, error } = await supabase.rpc("move_guests", { p_from: from, p_to: to, p_cause: tidyCause(cause), p_used: used });
  if (error) return failed("move guests to another room", error);
  if (data !== "done") return stale(MOVE_REFUSED[String(data)] ?? "Le délogement n’a pas été enregistré.");
  const { data: room } = await supabase.from("rooms").select("room_number").eq("id", to).maybeSingle();
  await record("room.move", from, { to: room?.room_number ?? null, used });
  await notifyGuestServicesMoved(to);
  if (used) await notifyRoomVacated(from, tidyCause(cause));
  revalidateApp();
  return ok();
}
