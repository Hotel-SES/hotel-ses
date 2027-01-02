"use server";

import { db, failed, ok, refuse, revalidateApp } from "@/lib/server/actions-kit";
import { getOwnStaffId, getSession, NOT_ALLOWED } from "@/lib/server/session";
import { NOTE_MAX, cleanNote } from "@/lib/notes";

const CHEF_ONLY = "Seul le chef du service peut écrire ou modifier ces notes.";
const UNREADABLE = `Écrivez une note de ${NOTE_MAX} caractères au plus.`;
const DENIED = "42501";

async function signedIn() {
  const session = await getSession();
  return session && !session.mustChangePassword ? getOwnStaffId() : null;
}

export async function addNote(requestId: number, text: string) {
  const staffId = await signedIn();
  if (staffId === null) return NOT_ALLOWED;
  const body = cleanNote(text);
  if (!body) return refuse(UNREADABLE);
  const { error } = await (await db()).from("request_notes").insert({ reclamation_id: requestId, body, created_by_staff_id: staffId });
  if (error) return error.code === DENIED ? refuse(CHEF_ONLY) : failed("add request note", error);
  revalidateApp();
  return ok();
}

export async function editNote(noteId: number, text: string) {
  if ((await signedIn()) === null) return NOT_ALLOWED;
  const body = cleanNote(text);
  if (!body) return refuse(UNREADABLE);
  const { data, error } = await (await db()).from("request_notes").update({ body }).eq("id", noteId).select("id");
  if (error) return failed("edit request note", error);
  if (!data.length) return refuse(CHEF_ONLY);
  revalidateApp();
  return ok();
}

export async function removeNote(noteId: number) {
  if ((await signedIn()) === null) return NOT_ALLOWED;
  const { data, error } = await (await db()).from("request_notes").delete().eq("id", noteId).select("id");
  if (error) return failed("remove request note", error);
  if (!data.length) return refuse(CHEF_ONLY);
  revalidateApp();
  return ok();
}
