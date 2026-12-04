"use server";

import { randomBytes } from "node:crypto";
import { checkHotelIdentity, HOTEL_BUCKET, logoPathPattern, logoProblem, LOGO_TYPES, type HotelIdentityInput, type LogoType } from "@/lib/hotel";
import { db, failed, ok, record, refuse, revalidateApp } from "@/lib/server/actions-kit";
import { loadHotel } from "@/lib/server/hotel";
import { deny } from "@/lib/server/session";
import { createAdminClient } from "@/utils/supabase/admin";

/**
 * The hotel's identity (Paramètres › Hôtel), changed by the admin: name, description,
 * city, country and logo. The row is written with the admin's own session (the database
 * lets an admin change these columns of their hotel only). The logo goes to the public
 * bucket through a short-lived upload link the server signs: the browser never writes
 * to Storage on its own.
 */

/** Saves the name, description, city and country. */
export async function updateHotelIdentity(input: HotelIdentityInput) {
  const denied = await deny("hotel.manage");
  if (denied) return denied;
  const checked = checkHotelIdentity(input);
  if ("problem" in checked) return refuse(checked.problem);
  const hotel = await loadHotel();
  const { error } = await (await db()).from("hotels").update(checked.identity).eq("id", hotel.id);
  if (error) return failed("update the hotel", error);
  const changed = (Object.keys(checked.identity) as (keyof HotelIdentityInput)[]).filter((k) => checked.identity[k] !== hotel[k]);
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

/** Makes an uploaded file the hotel's logo, and removes the previous one. */
export async function setHotelLogo(path: string) {
  const denied = await deny("hotel.manage");
  if (denied) return denied;
  const hotel = await loadHotel();
  if (!logoPathPattern(hotel.id).test(path)) return refuse("Logo introuvable.");
  const admin = createAdminClient();
  const name = path.slice(path.indexOf("/") + 1);
  const { data: files, error: listError } = await admin.storage.from(HOTEL_BUCKET).list(String(hotel.id), { search: name });
  if (listError) return failed("check the uploaded logo", listError);
  if (!files?.some((f) => f.name === name)) return refuse("Le logo n’a pas été envoyé. Réessayez.");

  const { error } = await (await db()).from("hotels").update({ logo_path: path }).eq("id", hotel.id);
  if (error) return failed("set the hotel logo", error);
  await replaced(hotel.logo_path, path);
  await record("hotel.logo", hotel.id, { logo: "new" });
  revalidateApp();
  return ok();
}

/** Takes the logo off: the app shows the hotel's initial instead. */
export async function removeHotelLogo() {
  const denied = await deny("hotel.manage");
  if (denied) return denied;
  const hotel = await loadHotel();
  if (!hotel.logo_path) return ok();
  const { error } = await (await db()).from("hotels").update({ logo_path: null }).eq("id", hotel.id);
  if (error) return failed("remove the hotel logo", error);
  await replaced(hotel.logo_path, null);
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
