import "server-only";
import { randomUUID } from "node:crypto";
import { PHOTOS_BUCKET, PHOTO_MAX_BYTES, PHOTO_TYPES, photoPathPattern, type PhotoType } from "@/lib/photos";
import { createAdminClient } from "@/utils/supabase/admin";
import { failed, ok, refuse } from "./actions-kit";

export async function photoTicket(folder: string, type: string) {
  const admin = createAdminClient();
  const { error: bucketError } = await admin.storage.createBucket(PHOTOS_BUCKET, { public: false, fileSizeLimit: PHOTO_MAX_BYTES, allowedMimeTypes: Object.keys(PHOTO_TYPES) });
  if (bucketError && !/already exists/i.test(bucketError.message)) return failed("create photos storage", bucketError);

  const path = `${folder}/${randomUUID()}.${PHOTO_TYPES[type as PhotoType]}`;
  const { data, error } = await admin.storage.from(PHOTOS_BUCKET).createSignedUploadUrl(path);
  if (error || !data) return failed("prepare photo upload", error ?? { message: "No upload link" });
  return ok({ path, token: data.token });
}

export async function missingPhoto(folder: string, path: string) {
  if (!photoPathPattern(folder).test(path)) return refuse("Photo introuvable.");
  const name = path.slice(folder.length + 1);
  const { data: files } = await createAdminClient().storage.from(PHOTOS_BUCKET).list(folder, { search: name });
  return files?.some((f) => f.name === name) ? null : refuse("La photo n’a pas été envoyée.");
}

export const erasePhotos = (paths: string[]) => createAdminClient().storage.from(PHOTOS_BUCKET).remove(paths);

export const photoMissing = () => new Response("Not found", { status: 404, headers: { "Cache-Control": "no-store" } });

export async function photoResponse(photo: { path: string; mime_type: string } | null) {
  if (!photo) return photoMissing();
  const { data: file, error } = await createAdminClient().storage.from(PHOTOS_BUCKET).download(photo.path);
  if (error || !file) return photoMissing();
  return new Response(file, {
    headers: {
      "Content-Type": photo.mime_type,
      "Cache-Control": "private, max-age=3600",
      "Content-Security-Policy": "default-src 'none'",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
