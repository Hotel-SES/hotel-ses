"use server";

import { randomBytes } from "node:crypto";
import { checkHotelIdentity, HOTEL_BUCKET, logoPathPattern, logoProblem, LOGO_TYPES, type HotelIdentityInput, type LogoType } from "@/lib/hotel";
import { db, failed, ok, record, refuse, revalidateApp } from "@/lib/server/actions-kit";
import { stale, stillAs } from "@/lib/server/clash";
import { loadHotel } from "@/lib/server/hotel";
import { deny } from "@/lib/server/session";
import { createAdminClient } from "@/utils/supabase/admin";

const IDENTITY_CHANGED = "L’identité de l’hôtel a été modifiée entre-temps. Rien n’a été enregistré : voici la version à jour.";
const LOGO_CHANGED = "Le logo de l’hôtel a été changé entre-temps. Rien n’a été enregistré : voici le logo à jour.";

const isIdentity = (v: unknown): v is HotelIdentityInput =>
  typeof v === "object" && v !== null && (["name", "description", "city", "country", "floor_report_reference"] as const).every((k) => typeof (v as Record<string, unknown>)[k] === "string") && Object.keys(v).length === 5;

export async function updateHotelIdentity(input: HotelIdentityInput, seen: HotelIdentityInput) {
  const denied = await deny("hotel.manage");
  if (denied) return denied;
  if (!isIdentity(seen)) return refuse("Fiche de l’hôtel non valide.");
  const checked = checkHotelIdentity(input);
  if ("problem" in checked) return refuse(checked.problem);
  const hotel = await loadHotel();
  const supabase = await db();
  const { data, error } = await stillAs(supabase.from("hotels").update(checked.identity).eq("id", hotel.id), { name: seen.name, description: seen.description, city: seen.city, country: seen.country, floor_report_reference: seen.floor_report_reference }).select("id");
  if (error) return failed("update the hotel", error);
  if (!data?.length) return stale(IDENTITY_CHANGED);
  const changed = (Object.keys(checked.identity) as (keyof HotelIdentityInput)[]).filter((k) => checked.identity[k] !== seen[k]);
  if (changed.length) await record("hotel.edit", hotel.id, { changed, name: checked.identity.name });
  revalidateApp();
  return ok();
}

export async function prepareHotelLogo(file: { type: string; size: number }) {
  const denied = await deny("hotel.manage");
  if (denied) return denied;
  const problem = logoProblem(file.type, file.size);
  if (problem) return refuse(problem);
  const hotel = await loadHotel();
  const path = `${hotel.id}/logo-${randomBytes(8).toString("hex")}.${LOGO_TYPES[file.type as LogoType]}`;
  const { data, error } = await createAdminClient().storage.from(HOTEL_BUCKET).createSignedUploadUrl(path);
  if (error || !data) return failed("prepare the logo upload", error ?? { message: "No upload link" });
  return ok({ path, token: data.token });
}

export async function setHotelLogo(path: string, seen: string | null) {
  const denied = await deny("hotel.manage");
  if (denied) return denied;
  if (seen !== null && typeof seen !== "string") return refuse("Logo introuvable.");
  const hotel = await loadHotel();
  if (!logoPathPattern(hotel.id).test(path)) return refuse("Logo introuvable.");
  const admin = createAdminClient();
  const name = path.slice(path.indexOf("/") + 1);
  const { data: files, error: listError } = await admin.storage.from(HOTEL_BUCKET).list(String(hotel.id), { search: name });
  if (listError) return failed("check the uploaded logo", listError);
  if (!files?.some((f) => f.name === name)) return refuse("Le logo n’a pas été envoyé. Réessayez.");

  const { data, error } = await stillAs((await db()).from("hotels").update({ logo_path: path }).eq("id", hotel.id), { logo_path: seen }).select("id");
  if (error) return failed("set the hotel logo", error);
  if (!data?.length) {
    await replaced(path, null);
    return stale(LOGO_CHANGED);
  }
  await replaced(seen, path);
  await record("hotel.logo", hotel.id, { logo: "new" });
  revalidateApp();
  return ok();
}

export async function removeHotelLogo(seen: string) {
  const denied = await deny("hotel.manage");
  if (denied) return denied;
  if (typeof seen !== "string" || !seen) return refuse("Logo introuvable.");
  const hotel = await loadHotel();
  const { data, error } = await (await db()).from("hotels").update({ logo_path: null }).eq("id", hotel.id).eq("logo_path", seen).select("id");
  if (error) return failed("remove the hotel logo", error);
  if (!data?.length) return stale(LOGO_CHANGED);
  await replaced(seen, null);
  await record("hotel.logo", hotel.id, { logo: "removed" });
  revalidateApp();
  return ok();
}

async function replaced(previous: string | null, current: string | null) {
  if (!previous || previous === current) return;
  const { error } = await createAdminClient().storage.from(HOTEL_BUCKET).remove([previous]);
  if (error) console.error("Failed to delete the previous logo:", error);
}
