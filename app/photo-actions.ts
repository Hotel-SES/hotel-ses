"use server";

import { randomUUID } from "node:crypto";
import { db, failed, ok, refuse } from "@/lib/server/actions-kit";
import { getOwnStaffId, getSession, NOT_ALLOWED } from "@/lib/server/session";
import { PHOTOS_BUCKET, PHOTOS_PER_REQUEST, PHOTO_MAX_BYTES, PHOTO_TYPES, photoPathPattern, photoProblem, type PhotoType, type RequestPhoto } from "@/lib/photos";
import { createAdminClient } from "@/utils/supabase/admin";

/**
 * Photos of a request. Who may see, add or remove one is the database's call
 * (reclamation_photos rules: whoever sees the request); the secret key only hands
 * out short-lived upload and viewing links, after the person's own read of the
 * request or photo has succeeded.
 */

/** Signed in with an employee record (a photo says who added it), or null. */
async function who() {
  const session = await getSession();
  if (!session || session.mustChangePassword) return null;
  const staffId = await getOwnStaffId();
  return staffId === null ? null : { session, staffId };
}

/** The request, read with the person's own rights: null when they may not see it. */
async function visibleRequest(requestId: number) {
  if (!Number.isInteger(requestId) || requestId <= 0) return null;
  const supabase = await db();
  const { data } = await supabase.from("reclamations").select("id").eq("id", requestId).maybeSingle();
  return data ? supabase : null;
}

/** The request's photos, each with a viewing link valid ten minutes. */
export async function requestPhotos(requestId: number) {
  const me = await who();
  if (!me) return NOT_ALLOWED;
  const supabase = await visibleRequest(requestId);
  if (!supabase) return refuse("Demande introuvable.");
  const { data, error } = await supabase.from("reclamation_photos").select("id, path, created_by_staff_id, created_at").eq("reclamation_id", requestId).order("created_at");
  if (error) return failed("read request photos", error);
  if (!data.length) return ok({ photos: [] as RequestPhoto[] });
  const { data: links, error: linkError } = await createAdminClient().storage.from(PHOTOS_BUCKET).createSignedUrls(data.map((p) => p.path as string), 600);
  if (linkError || !links) return failed("sign request photos", linkError ?? { message: "No links" });
  const url = new Map(links.map((l) => [l.path, l.signedUrl]));
  const photos: RequestPhoto[] = data.flatMap((p) =>
    url.get(p.path) ? [{ id: p.id, created_at: p.created_at, url: url.get(p.path)!, removable: p.created_by_staff_id === me.staffId || me.session.role === "admin" }] : []
  );
  return ok({ photos });
}

/** Where to upload one photo of the request: a link valid two hours, for one file. */
export async function preparePhoto(requestId: number, file: { type: string; size: number }) {
  if (!(await who())) return NOT_ALLOWED;
  const problem = photoProblem(file.type, file.size);
  if (problem) return refuse(problem);
  const supabase = await visibleRequest(requestId);
  if (!supabase) return refuse("Demande introuvable.");
  const { count } = await supabase.from("reclamation_photos").select("id", { count: "exact", head: true }).eq("reclamation_id", requestId);
  if ((count ?? 0) >= PHOTOS_PER_REQUEST) return refuse(`${PHOTOS_PER_REQUEST} photos au plus par demande.`);

  const admin = createAdminClient();
  const { error: bucketError } = await admin.storage.createBucket(PHOTOS_BUCKET, { public: false, fileSizeLimit: PHOTO_MAX_BYTES, allowedMimeTypes: Object.keys(PHOTO_TYPES) });
  if (bucketError && !/already exists/i.test(bucketError.message)) return failed("create photos storage", bucketError);

  const path = `${requestId}/${randomUUID()}.${PHOTO_TYPES[file.type as PhotoType]}`;
  const { data, error } = await admin.storage.from(PHOTOS_BUCKET).createSignedUploadUrl(path);
  if (error || !data) return failed("prepare photo upload", error ?? { message: "No upload link" });
  return ok({ path, token: data.token });
}

/** Records a photo once its file is uploaded; the database checks the person may. */
export async function addPhoto(requestId: number, photo: { path: string; type: string; size: number }) {
  const me = await who();
  if (!me) return NOT_ALLOWED;
  const problem = photoProblem(photo.type, photo.size);
  if (problem) return refuse(problem);
  if (!photoPathPattern(requestId).test(photo.path)) return refuse("Photo introuvable.");
  // the file must really be there (uploaded with the link above)
  const admin = createAdminClient();
  const [folder, name] = photo.path.split("/");
  const { data: files } = await admin.storage.from(PHOTOS_BUCKET).list(folder, { search: name });
  if (!files?.some((f) => f.name === name)) return refuse("La photo n’a pas été envoyée.");

  const supabase = await db();
  const { error } = await supabase.from("reclamation_photos").insert({ reclamation_id: requestId, path: photo.path, mime_type: photo.type, size_bytes: photo.size, created_by_staff_id: me.staffId });
  if (error) {
    await admin.storage.from(PHOTOS_BUCKET).remove([photo.path]);
    return /Six photos/.test(error.message) ? refuse(`${PHOTOS_PER_REQUEST} photos au plus par demande.`) : failed("add request photo", error);
  }
  return ok();
}

/** Removes a photo: one's own, or any for the admin (the database decides). */
export async function removePhoto(photoId: number) {
  if (!(await who())) return NOT_ALLOWED;
  const supabase = await db();
  const { data, error } = await supabase.from("reclamation_photos").delete().eq("id", photoId).select("path");
  if (error) return failed("remove request photo", error);
  if (!data.length) return refuse("Vous ne pouvez retirer que vos propres photos.");
  await createAdminClient().storage.from(PHOTOS_BUCKET).remove(data.map((p) => p.path as string));
  return ok();
}
