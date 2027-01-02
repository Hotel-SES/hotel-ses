"use server";

import { CLOSE_REFUSED, SERVICE_NOTE_MAX, checkService, servicePhotoFolder, type ServiceDraft, type ServiceRow } from "@/lib/guest-services";
import { PHOTOS_PER_REQUEST, photoProblem } from "@/lib/photos";
import { db, failed, ok, record, refuse, revalidateApp, type Db } from "@/lib/server/actions-kit";
import { stale, stillAs } from "@/lib/server/clash";
import { guestServiceText, notifyGuestServiceReady, notifyGuestServiceToPrepare } from "@/lib/server/notify";
import { erasePhotos, missingPhoto, photoTicket } from "@/lib/server/photo-storage";
import { deny, getOwnStaffId, NOT_ALLOWED } from "@/lib/server/session";
import type { ActivityAction } from "@/lib/activity";

const CHANGED = "Ce service a été modifié, terminé ou annulé entre-temps. Rien n’a été enregistré : voici sa version à jour.";
const RULE_BROKEN = "23514";
const isId = (id: unknown): id is number => Number.isSafeInteger(id) && (id as number) > 0;

async function log(action: ActivityAction, id: number) {
  const text = await guestServiceText(id);
  await record(action, id, text ? { room: text.room, label: text.label, level: text.level } : {});
}

export async function addGuestService(draft: ServiceDraft) {
  const denied = await deny("services.create");
  if (denied) return denied;
  const staffId = await getOwnStaffId();
  if (staffId === null) return NOT_ALLOWED;
  const checked = checkService(draft, Date.now());
  if ("problem" in checked) return refuse(checked.problem);
  const { data, error } = await (await db()).from("guest_services").insert({ ...checked.row, created_by_staff_id: staffId }).select("id").single();
  if (error) return error.code === RULE_BROKEN ? stale(error.message) : failed("add a guest service", error);
  await log("guest_service.create", data.id);
  await notifyGuestServiceToPrepare(data.id, "new");
  revalidateApp();
  return ok({ id: data.id as number });
}

export async function editGuestService(id: number, draft: ServiceDraft, seen: ServiceRow) {
  const denied = await deny("services.create");
  if (denied) return denied;
  if (!isId(id) || typeof seen !== "object" || seen === null) return refuse("Service introuvable.");
  const before: ServiceRow = { room_id: seen.room_id, type: seen.type, guest_level: seen.guest_level, note: seen.note, due_at: seen.due_at };
  const checked = checkService(draft, Date.now(), before);
  if ("problem" in checked) return refuse(checked.problem);
  const { data, error } = await stillAs((await db()).from("guest_services").update(checked.row).eq("id", id).eq("status", "OPEN"), { ...before }).select("id");
  if (error) return error.code === RULE_BROKEN ? stale(error.message) : failed("edit a guest service", error);
  if (!data.length) return stale(CHANGED);
  await log("guest_service.edit", id);
  await notifyGuestServiceToPrepare(id, "edited");
  revalidateApp();
  return ok();
}

async function close(id: number, done: boolean, note: string | null) {
  const { data, error } = await (await db()).rpc("close_guest_service", { p_id: id, p_done: done, p_note: note });
  if (error) return failed("close a guest service", error);
  return data === "ok" ? null : stale(CLOSE_REFUSED[String(data)] ?? CHANGED);
}

export async function cancelGuestService(id: number) {
  const denied = await deny("services.create");
  if (denied) return denied;
  if (!isId(id)) return refuse("Service introuvable.");
  const refusal = await close(id, false, null);
  if (refusal) return refusal;
  await log("guest_service.cancel", id);
  await notifyGuestServiceToPrepare(id, "cancelled");
  revalidateApp();
  return ok();
}

export async function finishGuestService(id: number, note: string) {
  const denied = await deny("services.prepare");
  if (denied) return denied;
  if (!isId(id)) return refuse("Service introuvable.");
  if (typeof note !== "string" || note.trim().length > SERVICE_NOTE_MAX) return refuse(`${SERVICE_NOTE_MAX} caractères au plus.`);
  const refusal = await close(id, true, note);
  if (refusal) return refusal;
  await log("guest_service.ready", id);
  await notifyGuestServiceReady(id);
  revalidateApp();
  return ok();
}

export async function reopenGuestService(id: number) {
  const denied = (await deny("services.prepare")) && (await deny("services.create"));
  if (denied) return denied;
  if (!isId(id)) return refuse("Service introuvable.");
  const { data, error } = await (await db()).rpc("reopen_guest_service", { p_id: id });
  if (error) return failed("reopen a guest service", error);
  if (!data) return stale(CHANGED);
  await log("guest_service.reopen", id);
  await notifyGuestServiceToPrepare(id, "reopened");
  revalidateApp();
  return ok();
}

const openService = async (supabase: Db, id: number) => isId(id) && Boolean((await supabase.from("guest_services").select("id").eq("id", id).eq("status", "OPEN").maybeSingle()).data);

export async function prepareServicePhoto(serviceId: number, file: { type: string; size: number }) {
  const denied = await deny("services.prepare");
  if (denied) return denied;
  const problem = photoProblem(file.type, file.size);
  if (problem) return refuse(problem);
  if (!(await openService(await db(), serviceId))) return stale(CHANGED);
  return photoTicket(servicePhotoFolder(serviceId), file.type);
}

export async function addServicePhoto(serviceId: number, photo: { path: string; type: string; size: number }) {
  const denied = await deny("services.prepare");
  if (denied) return denied;
  const problem = photoProblem(photo.type, photo.size);
  if (problem) return refuse(problem);
  if (!isId(serviceId)) return refuse("Service introuvable.");
  const missing = await missingPhoto(servicePhotoFolder(serviceId), photo.path);
  if (missing) return missing;
  const { error } = await (await db()).from("guest_service_photos").insert({ service_id: serviceId, path: photo.path, mime_type: photo.type, size_bytes: photo.size, created_by_staff_id: await getOwnStaffId() });
  if (error) {
    await erasePhotos([photo.path]);
    return /Six photos/.test(error.message) ? refuse(`${PHOTOS_PER_REQUEST} photos au plus par service.`) : failed("add a guest service photo", error);
  }
  revalidateApp();
  return ok();
}

export async function removeServicePhoto(photoId: number) {
  const denied = await deny("services.prepare");
  if (denied) return denied;
  if (!isId(photoId)) return refuse("Photo introuvable.");
  const { data, error } = await (await db()).from("guest_service_photos").delete().eq("id", photoId).select("path");
  if (error) return failed("remove a guest service photo", error);
  if (!data.length) return stale(CHANGED);
  await erasePhotos(data.map((p) => p.path as string));
  revalidateApp();
  return ok();
}
