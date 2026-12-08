"use server";

import { randomBytes } from "node:crypto";
import { checkHotelIdentity, HOTEL_BUCKET, logoPathPattern, logoProblem, LOGO_TYPES, type HotelIdentityInput, type LogoType } from "@/lib/hotel";
import { db, failed, ok, record, refuse, revalidateApp } from "@/lib/server/actions-kit";
import { stale, stillAs } from "@/lib/server/clash";
import { loadHotel } from "@/lib/server/hotel";
import { deny } from "@/lib/server/session";
import { createAdminClient } from "@/utils/supabase/admin";

/**
 * The hotel's identity (Paramètres › Hôtel), changed by the admin: name, description,
 * city, country and logo. The row is written with the admin's own session (the database
 * lets an admin change these columns of their hotel only). The logo goes to the public
 * bucket through a short-lived upload link the server signs: the browser never writes
 * to Storage on its own.
 *
 * Every change states what the screen showed of what it replaces (lib/server/clash.ts):
 * two admins, or one admin on two devices, never silently undo each other's change.
 */

const IDENTITY_CHANGED = "L’identité de l’hôtel a été modifiée entre-temps. Rien n’a été enregistré : voici la version à jour.";
const LOGO_CHANGED = "Le logo de l’hôtel a été changé entre-temps. Rien n’a été enregistré : voici le logo à jour.";

/** Checks a HotelIdentityInput sent by a client (shape only; the database compares the values). */
const isIdentity = (v: unknown): v is HotelIdentityInput =>
  typeof v === "object" && v !== null && (["name", "description", "city", "country"] as const).every((k) => typeof (v as Record<string, unknown>)[k] === "string") && Object.keys(v).length === 4;

/** Saves the name, description, city and country. `seen`: those four as the form loaded them; refused if any changed since. */
export async function updateHotelIdentity(input: HotelIdentityInput, seen: HotelIdentityInput) {
  const denied = await deny("hotel.manage");
  if (denied) return denied;
  if (!isIdentity(seen)) return refuse("Fiche de l’hôtel non valide.");
  const checked = checkHotelIdentity(input);
  if ("problem" in checked) return refuse(checked.problem);
  const hotel = await loadHotel();
  const supabase = await db();
  const { data, error } = await stillAs(supabase.from("hotels").update(checked.identity).eq("id", hotel.id), { name: seen.name, description: seen.description, city: seen.city, country: seen.country }).select("id");
  if (error) return failed("update the hotel", error);
  // the hotel row is never deleted: no row matched means the identity changed
  if (!data?.length) return stale(IDENTITY_CHANGED);
  const changed = (Object.keys(checked.identity) as (keyof HotelIdentityInput)[]).filter((k) => checked.identity[k] !== seen[k]);
  if (changed.length) await record("hotel.edit", hotel.id, { changed, name: checked.identity.name });
  revalidateApp();
  return ok();
}

/** Where a new logo may be uploaded: a link valid for a short time, to a new file name. */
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

/**
 * Makes an uploaded file the hotel's logo, and removes the previous one. `seen`: the
 * logo the screen showed (null: none); refused if it changed since, and the uploaded
 * file is then deleted rather than left unused.
 */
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
  // the file replaced is the one the write matched, `seen`
  await replaced(seen, path);
  await record("hotel.logo", hotel.id, { logo: "new" });
  revalidateApp();
  return ok();
}

/** Takes the logo off: the app shows the hotel's initial instead. `seen`: the logo the screen showed; refused if it changed since. */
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

/** Deletes the file a logo change left behind. A failure leaves an unused file, never a broken logo. */
async function replaced(previous: string | null, current: string | null) {
  if (!previous || previous === current) return;
  const { error } = await createAdminClient().storage.from(HOTEL_BUCKET).remove([previous]);
  if (error) console.error("Failed to delete the previous logo:", error);
}
