"use server";

import { db, failed, ok, refuse, revalidateApp } from "@/lib/server/actions-kit";
import { getOwnStaffId, getSession, NOT_ALLOWED } from "@/lib/server/session";
import { erasePhotos, missingPhoto, photoTicket } from "@/lib/server/photo-storage";
import { inOrder, isPhotoKind, PHOTOS_PER_REQUEST, photoProblem, type PhotoKind, type RequestPhoto } from "@/lib/photos";

async function who() {
  const session = await getSession();
  if (!session || session.mustChangePassword) return null;
  const staffId = await getOwnStaffId();
  return staffId === null ? null : { session, staffId };
}

async function visibleRequest(requestId: number) {
  if (!Number.isInteger(requestId) || requestId <= 0) return null;
  const supabase = await db();
  const { data } = await supabase.from("reclamations").select("id").eq("id", requestId).maybeSingle();
  return data ? supabase : null;
}

export async function requestPhotos(requestId: number) {
  const me = await who();
  if (!me) return NOT_ALLOWED;
  const supabase = await visibleRequest(requestId);
  if (!supabase) return refuse("Requête introuvable.");
  const { data, error } = await supabase.from("reclamation_photos").select("id, kind, created_by_staff_id, created_at, created_by:staff(full_name)").eq("reclamation_id", requestId);
  if (error) return failed("read request photos", error);
  const rows = data as unknown as { id: number; kind: PhotoKind; created_by_staff_id: number | null; created_at: string; created_by: { full_name: string } | null }[];
  const photos: RequestPhoto[] = inOrder(rows).map((p) => ({
    id: p.id,
    kind: p.kind,
    created_at: p.created_at,
    removable: p.created_by_staff_id === me.staffId || me.session.role === "admin",
    by: p.created_by?.full_name ?? null,
  }));
  return ok({ photos });
}

export async function preparePhoto(requestId: number, file: { type: string; size: number }) {
  if (!(await who())) return NOT_ALLOWED;
  const problem = photoProblem(file.type, file.size);
  if (problem) return refuse(problem);
  const supabase = await visibleRequest(requestId);
  if (!supabase) return refuse("Requête introuvable.");
  const { count } = await supabase.from("reclamation_photos").select("id", { count: "exact", head: true }).eq("reclamation_id", requestId);
  if ((count ?? 0) >= PHOTOS_PER_REQUEST) return refuse(`${PHOTOS_PER_REQUEST} photos au plus par requête.`);
  return photoTicket(String(requestId), file.type);
}

export async function addPhoto(requestId: number, photo: { path: string; type: string; size: number; kind: PhotoKind }) {
  const me = await who();
  if (!me) return NOT_ALLOWED;
  const problem = photoProblem(photo.type, photo.size);
  if (problem) return refuse(problem);
  if (!isPhotoKind(photo.kind)) return refuse("Photo introuvable.");
  const missing = await missingPhoto(String(requestId), photo.path);
  if (missing) return missing;

  const supabase = await db();
  const { error } = await supabase.from("reclamation_photos").insert({ reclamation_id: requestId, path: photo.path, mime_type: photo.type, size_bytes: photo.size, kind: photo.kind, created_by_staff_id: me.staffId });
  if (error) {
    await erasePhotos([photo.path]);
    return /Six photos/.test(error.message) ? refuse(`${PHOTOS_PER_REQUEST} photos au plus par requête.`) : failed("add request photo", error);
  }
  revalidateApp();
  return ok();
}

export async function removePhoto(photoId: number) {
  if (!(await who())) return NOT_ALLOWED;
  const supabase = await db();
  const { data, error } = await supabase.from("reclamation_photos").delete().eq("id", photoId).select("path");
  if (error) return failed("remove request photo", error);
  if (!data.length) return refuse("Vous ne pouvez retirer que vos propres photos.");
  await erasePhotos(data.map((p) => p.path as string));
  revalidateApp();
  return ok();
}
