"use server";

import type { HotelRoom } from "@/utils/roomsData";
import { db, failed, ok, record, recordMany, refuse, revalidateApp } from "@/lib/server/actions-kit";
import { stale } from "@/lib/server/clash";
import { deny, getOwnStaffId, getSession, NOT_ALLOWED } from "@/lib/server/session";
import { notifyRequestResolved, withdrawRequestResolved } from "@/lib/server/notify";
import { BULK_MAX, NOTE_NEEDED, ROOMS_BULK_MAX, REQUEST_STATUS_COLUMNS, cleanResolutionNote, undoRefusal, type RequestStatusFields } from "@/lib/tickets";
import { CLEANING_LABEL, skippedRoomsNote } from "@/lib/rooms";

/**
 * Many requests or rooms at once (a selection), and « Annuler » right after a change.
 * Every change returns what it replaced, so the toast can offer to put it back; the
 * undo is checked here, not trusted from the browser (lib/tickets.ts undoRefusal), and
 * the row rules decide, as for any write.
 */

const cleanIds = (ids: readonly number[]) => [...new Set(ids.filter((id) => Number.isInteger(id) && id > 0))];

/** Takes several requests in charge (the open ones among them). */
export async function acknowledgeRequests(ids: number[]) {
  const denied = await deny("requests.acknowledge");
  if (denied) return denied;
  const wanted = cleanIds(ids);
  if (!wanted.length || wanted.length > BULK_MAX) return refuse(`Choisissez de 1 à ${BULK_MAX} requêtes.`);
  const supabase = await db();
  const { data: before, error: readError } = await supabase.from("reclamations").select(REQUEST_STATUS_COLUMNS).in("id", wanted).eq("status", "OPEN");
  if (readError) return failed("read requests", readError);
  const changed = (before ?? []) as RequestStatusFields[];
  if (!changed.length) return refuse("Aucune de ces requêtes n’est à prendre en charge.");

  const me = await getOwnStaffId();
  const { error } = await supabase
    .from("reclamations")
    .update({ status: "IN_PROGRESS", acknowledged_at: new Date().toISOString(), acknowledged_by_staff_id: me })
    .in("id", changed.map((r) => r.id))
    .eq("status", "OPEN");
  if (error) return failed("acknowledge requests", error);

  await Promise.all(changed.map((r) => record("request.acknowledge", r.id, { bulk: changed.length })));
  revalidateApp();
  return ok({ before: changed });
}

/** Resolves several requests (the unresolved ones among them) with one note on what was done; whoever created each is told. */
export async function resolveRequests(ids: number[], note: string) {
  const denied = await deny("requests.resolve");
  if (denied) return denied;
  const resolution_note = cleanResolutionNote(note);
  if (!resolution_note) return refuse(NOTE_NEEDED);
  const wanted = cleanIds(ids);
  if (!wanted.length || wanted.length > BULK_MAX) return refuse(`Choisissez de 1 à ${BULK_MAX} requêtes.`);
  const supabase = await db();
  const { data: before, error: readError } = await supabase.from("reclamations").select(REQUEST_STATUS_COLUMNS).in("id", wanted).neq("status", "RESOLVED");
  if (readError) return failed("read requests", readError);
  const changed = (before ?? []) as RequestStatusFields[];
  if (!changed.length) return refuse("Ces requêtes sont déjà résolues.");

  const { error } = await supabase
    .from("reclamations")
    .update({ status: "RESOLVED", resolved_at: new Date().toISOString(), resolved_by_staff_id: await getOwnStaffId(), resolution_note })
    .in("id", changed.map((r) => r.id))
    .neq("status", "RESOLVED");
  if (error) return failed("resolve requests", error);

  await Promise.all(changed.flatMap((r) => [notifyRequestResolved(r.id), record("request.resolve", r.id, { bulk: changed.length, note: resolution_note })]));
  revalidateApp();
  return ok({ before: changed });
}

/**
 * « Annuler » after taking or resolving requests: puts back their status as it was,
 * only for one's own change of the last minutes (undoRefusal). Works for every screen
 * that changes a status (the requests list, a room, a team's workspace).
 */
export async function undoRequestStatus(before: RequestStatusFields[]) {
  const session = await getSession();
  if (!session || session.mustChangePassword) return NOT_ALLOWED;
  const me = await getOwnStaffId();
  if (me === null) return NOT_ALLOWED;
  if (!Array.isArray(before) || !before.length || before.length > BULK_MAX) return refuse("Rien à annuler.");
  const supabase = await db();
  const { data: now, error: readError } = await supabase.from("reclamations").select(REQUEST_STATUS_COLUMNS).in("id", cleanIds(before.map((b) => b.id)));
  if (readError) return failed("read requests", readError);
  const current = new Map(((now ?? []) as RequestStatusFields[]).map((r) => [r.id, r]));

  const at = Date.now();
  for (const b of before) {
    const row = current.get(b.id);
    const refusal = row ? undoRefusal(b, row, me, at) : "Requête introuvable.";
    if (refusal) return refuse(refusal);
  }
  for (const b of before) {
    const { data: undone, error } = await supabase
      .from("reclamations")
      .update({
        status: b.status,
        acknowledged_at: b.acknowledged_at,
        acknowledged_by_staff_id: b.acknowledged_by_staff_id ?? null,
        assigned_staff_id: b.assigned_staff_id ?? null,
        resolved_at: b.resolved_at,
        resolved_by_staff_id: b.resolved_by_staff_id ?? null,
        resolution_note: null, // `before` is never resolved (undoRefusal)
      })
      .eq("id", b.id)
      .eq("status", current.get(b.id)!.status) // still the change undoRefusal checked
      .select("id");
    if (error) return failed("undo request status", error);
    if (!undone?.length) return stale("Cette requête a été modifiée entre-temps : ce changement ne peut plus être annulé.");
    await record("request.undo", b.id, { status: b.status });
    // a resolve taken back: its « résolue » notification is no longer true
    const was = current.get(b.id);
    if (was?.status === "RESOLVED" && b.status !== "RESOLVED") await withdrawRequestResolved(b.id);
  }
  revalidateApp();
  return ok();
}

type Cleaning = HotelRoom["cleaning_status"];
const CLEANING = Object.keys(CLEANING_LABEL) as Cleaning[];

/** One room as the screen showed it, for a change that applies only if it still is. */
type RoomCleaningSeen = { id: number; cleaning_status: Cleaning };
const isSeenList = (seen: unknown, max: number): seen is RoomCleaningSeen[] =>
  Array.isArray(seen) && seen.length > 0 && seen.length <= max && seen.every((s) => Number.isInteger(s?.id) && s.id > 0 && CLEANING.includes(s?.cleaning_status));

/**
 * Several rooms to one cleaning state; returns each changed room's state before, for
 * « Annuler ». `seen`: each room's state on screen. A room changed since (a departure
 * made it dirty, a colleague cleaned it) is left as it is and counted in `skipped`.
 */
export async function setRoomsCleaning(seen: RoomCleaningSeen[], status: Cleaning) {
  const denied = await deny("rooms.cleaning");
  if (denied) return denied;
  if (!CLEANING.includes(status)) return refuse("État de ménage non valide.");
  if (!isSeenList(seen, ROOMS_BULK_MAX)) return refuse(`Choisissez de 1 à ${ROOMS_BULK_MAX} chambres.`);
  const supabase = await db();

  const changed: RoomCleaningSeen[] = [];
  let skipped = 0;
  for (const from of CLEANING) {
    if (from === status) continue; // already in that state: nothing to do
    const ids = cleanIds(seen.filter((s) => s.cleaning_status === from).map((s) => s.id));
    if (!ids.length) continue;
    const { data, error } = await supabase.from("rooms").update({ cleaning_status: status }).in("id", ids).eq("cleaning_status", from).select("id");
    if (error) return failed("update cleaning status", error);
    const done = new Set((data ?? []).map((r: { id: number }) => r.id));
    for (const id of ids) {
      if (done.has(id)) changed.push({ id, cleaning_status: from });
      else skipped++;
    }
  }
  if (!changed.length && skipped) return stale(`${skippedRoomsNote(skipped)} Rien n’a été enregistré : voici leur état à jour.`);
  await recordMany("room.cleaning", changed.map((r) => ({ entityId: r.id, details: { status, bulk: changed.length } })));
  revalidateApp();
  return ok({ before: changed, skipped });
}

/** « Annuler » after changing rooms' cleaning state to `from`: each room still in that state goes back to its state before. */
export async function undoRoomsCleaning(before: RoomCleaningSeen[], from: Cleaning) {
  const denied = await deny("rooms.cleaning");
  if (denied) return denied;
  if (!CLEANING.includes(from) || !isSeenList(before, ROOMS_BULK_MAX)) return refuse("Rien à annuler.");
  const supabase = await db();
  let skipped = 0;
  for (const status of CLEANING) {
    const ids = cleanIds(before.filter((b) => b.cleaning_status === status).map((b) => b.id));
    if (!ids.length) continue;
    const { data, error } = await supabase.from("rooms").update({ cleaning_status: status }).in("id", ids).eq("cleaning_status", from).select("id");
    if (error) return failed("undo cleaning status", error);
    const done = (data ?? []).map((r: { id: number }) => r.id);
    skipped += ids.length - done.length;
    await recordMany("room.cleaning", done.map((id: number) => ({ entityId: id, details: { status, undo: true } })));
  }
  if (skipped === before.length) return stale("Ces chambres ont été modifiées entre-temps : ce changement ne peut plus être annulé.");
  revalidateApp();
  return ok({ skipped });
}
