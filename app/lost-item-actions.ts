"use server";

import { checkLostItem, checkReturnedTo, lostPhotoFolder, type LostItemDraft } from "@/lib/lost-items";
import { photoProblem } from "@/lib/photos";
import { db, failed, ok, record, refuse, revalidateApp } from "@/lib/server/actions-kit";
import { stale, stillAs } from "@/lib/server/clash";
import { erasePhotos, missingPhoto, photoTicket } from "@/lib/server/photo-storage";
import { deny, getOwnStaffId, NOT_ALLOWED } from "@/lib/server/session";

const CHANGED = "Cet objet a été modifié, remis ou supprimé entre-temps. Rien n’a été enregistré : voici sa version à jour.";
const IN_REPORT = "Cet objet figure dans un rapport signé ou a déjà été remis : il ne peut plus être supprimé.";
const isId = (id: unknown): id is number => Number.isSafeInteger(id) && (id as number) > 0;

export async function addLostItem(draft: LostItemDraft) {
  const denied = await deny("floor_reports.write");
  if (denied) return denied;
  const staffId = await getOwnStaffId();
  if (staffId === null) return NOT_ALLOWED;
  const checked = checkLostItem(draft);
  if ("problem" in checked) return refuse(checked.problem);
  const { data, error } = await (await db()).from("lost_items").insert({ ...checked.row, created_by_staff_id: staffId }).select("id").single();
  if (error) return failed("add a lost item", error);
  await record("lost_item.create", data.id, { object: checked.row.object });
  revalidateApp();
  return ok({ id: data.id as number });
}

export async function editLostItem(id: number, draft: LostItemDraft, seen: LostItemDraft) {
  const denied = await deny("floor_reports.write");
  if (denied) return denied;
  if (!isId(id) || typeof seen !== "object" || seen === null) return refuse("Objet introuvable.");
  const checked = checkLostItem(draft);
  if ("problem" in checked) return refuse(checked.problem);
  const before = { object: seen.object, found_where: seen.found_where, left_where: seen.left_where };
  const { data, error } = await stillAs((await db()).from("lost_items").update(checked.row).eq("id", id), before).select("id");
  if (error) return failed("edit a lost item", error);
  if (!data.length) return stale(CHANGED);
  await record("lost_item.edit", id, { object: checked.row.object });
  revalidateApp();
  return ok({ id });
}

export async function removeLostItem(id: number) {
  const denied = await deny("floor_reports.write");
  if (denied) return denied;
  if (!isId(id)) return refuse("Objet introuvable.");
  const { data, error } = await (await db()).from("lost_items").delete().eq("id", id).select("object, photo_path");
  if (error) return failed("remove a lost item", error);
  if (!data.length) return stale(IN_REPORT);
  if (data[0].photo_path) await erasePhotos([data[0].photo_path]);
  await record("lost_item.delete", id, { object: data[0].object });
  revalidateApp();
  return ok();
}

export async function returnLostItem(id: number, to: string) {
  const denied = await deny("lost_items.return");
  if (denied) return denied;
  if (!isId(id)) return refuse("Objet introuvable.");
  const checked = checkReturnedTo(to);
  if ("problem" in checked) return refuse(checked.problem);
  return move(id, "return", { p_id: id, p_to: checked.name });
}

export async function keepLostItem(id: number) {
  const denied = await deny("lost_items.return");
  if (denied) return denied;
  if (!isId(id)) return refuse("Objet introuvable.");
  return move(id, "keep", { p_id: id });
}

async function move(id: number, what: "return" | "keep", args: Record<string, unknown>) {
  const supabase = await db();
  const { data: done, error } = await supabase.rpc(`${what}_lost_item`, args);
  if (error) return failed(`${what} a lost item`, error);
  if (!done) return stale(CHANGED);
  const { data } = await supabase.from("lost_items").select("object").eq("id", id).maybeSingle();
  await record(`lost_item.${what}`, id, { object: data?.object ?? null });
  revalidateApp();
  return ok();
}

export async function prepareLostPhoto(id: number, file: { type: string; size: number }) {
  const denied = await deny("floor_reports.write");
  if (denied) return denied;
  const problem = photoProblem(file.type, file.size);
  if (problem) return refuse(problem);
  if (!isId(id) || !(await (await db()).from("lost_items").select("id").eq("id", id).is("returned_at", null).maybeSingle()).data) return stale(CHANGED);
  return photoTicket(lostPhotoFolder(id), file.type);
}

export async function setLostPhoto(id: number, photo: { path: string; type: string; size: number }) {
  const denied = await deny("floor_reports.write");
  if (denied) return denied;
  const problem = photoProblem(photo.type, photo.size);
  if (problem) return refuse(problem);
  if (!isId(id)) return refuse("Objet introuvable.");
  const missing = await missingPhoto(lostPhotoFolder(id), photo.path);
  if (missing) return missing;
  const supabase = await db();
  const { data: before } = await supabase.from("lost_items").select("photo_path").eq("id", id).maybeSingle();
  const { data, error } = await supabase.from("lost_items").update({ photo_path: photo.path, photo_type: photo.type }).eq("id", id).select("id");
  if (error || !data.length) {
    await erasePhotos([photo.path]);
    return error ? failed("set the photo of a lost item", error) : stale(CHANGED);
  }
  if (before?.photo_path) await erasePhotos([before.photo_path]);
  revalidateApp();
  return ok();
}
