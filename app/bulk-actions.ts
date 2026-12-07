"use server";

import type { HotelRoom } from "@/utils/roomsData";
import { db, failed, ok, record, recordMany, refuse, revalidateApp } from "@/lib/server/actions-kit";
import { deny, getOwnStaffId, getSession, NOT_ALLOWED } from "@/lib/server/session";
import { notifyRequestResolved, withdrawRequestResolved } from "@/lib/server/notify";
import { BULK_MAX, ROOMS_BULK_MAX, REQUEST_STATUS_COLUMNS, undoRefusal, type RequestStatusFields } from "@/lib/tickets";
import { CLEANING_LABEL } from "@/lib/rooms";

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
  if (!wanted.length || wanted.length > BULK_MAX) return refuse(`Choisissez de 1 à ${BULK_MAX} demandes.`);
  const supabase = await db();
  const { data: before, error: readError } = await supabase.from("reclamations").select(REQUEST_STATUS_COLUMNS).in("id", wanted).eq("status", "OPEN");
  if (readError) return failed("read requests", readError);
  const changed = (before ?? []) as RequestStatusFields[];
  if (!changed.length) return refuse("Aucune de ces demandes n’est à prendre en charge.");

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

/** Resolves several requests (the unresolved ones among them); whoever created each is told. */
export async function resolveRequests(ids: number[]) {
  const denied = await deny("requests.resolve");
  if (denied) return denied;
  const wanted = cleanIds(ids);
  if (!wanted.length || wanted.length > BULK_MAX) return refuse(`Choisissez de 1 à ${BULK_MAX} demandes.`);
  const supabase = await db();
  const { data: before, error: readError } = await supabase.from("reclamations").select(REQUEST_STATUS_COLUMNS).in("id", wanted).neq("status", "RESOLVED");
  if (readError) return failed("read requests", readError);
  const changed = (before ?? []) as RequestStatusFields[];
  if (!changed.length) return refuse("Ces demandes sont déjà résolues.");

  const { error } = await supabase
    .from("reclamations")
    .update({ status: "RESOLVED", resolved_at: new Date().toISOString(), resolved_by_staff_id: await getOwnStaffId() })
    .in("id", changed.map((r) => r.id))
    .neq("status", "RESOLVED");
  if (error) return failed("resolve requests", error);

  await Promise.all(changed.flatMap((r) => [notifyRequestResolved(r.id), record("request.resolve", r.id, { bulk: changed.length })]));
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
    const refusal = row ? undoRefusal(b, row, me, at) : "Demande introuvable.";
    if (refusal) return refuse(refusal);
  }
  for (const b of before) {
    const { error } = await supabase
      .from("reclamations")
      .update({
        status: b.status,
        acknowledged_at: b.acknowledged_at,
        acknowledged_by_staff_id: b.acknowledged_by_staff_id ?? null,
        assigned_staff_id: b.assigned_staff_id ?? null,
        resolved_at: b.resolved_at,
        resolved_by_staff_id: b.resolved_by_staff_id ?? null,
      })
      .eq("id", b.id);
    if (error) return failed("undo request status", error);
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

/** Several rooms to one cleaning state; returns each room's state before, for « Annuler ». */
export async function setRoomsCleaning(ids: number[], status: Cleaning) {
  const denied = await deny("rooms.cleaning");
  if (denied) return denied;
  if (!CLEANING.includes(status)) return refuse("État de ménage non valide.");
  const wanted = cleanIds(ids);
  if (!wanted.length || wanted.length > ROOMS_BULK_MAX) return refuse(`Choisissez de 1 à ${ROOMS_BULK_MAX} chambres.`);
  const supabase = await db();
  const { data: before, error: readError } = await supabase.from("rooms").select("id, cleaning_status").in("id", wanted).neq("cleaning_status", status);
  if (readError) return failed("read rooms", readError);
  const changed = (before ?? []) as { id: number; cleaning_status: Cleaning }[];
  if (!changed.length) return ok({ before: changed });

  const { error } = await supabase.from("rooms").update({ cleaning_status: status }).in("id", changed.map((r) => r.id));
  if (error) return failed("update cleaning status", error);
  await recordMany("room.cleaning", changed.map((r) => ({ entityId: r.id, details: { status, bulk: changed.length } })));
  revalidateApp();
  return ok({ before: changed });
}

/** « Annuler » after changing rooms' cleaning state: each room back to its state before. */
export async function undoRoomsCleaning(before: { id: number; cleaning_status: Cleaning }[]) {
  const denied = await deny("rooms.cleaning");
  if (denied) return denied;
  if (!Array.isArray(before) || !before.length || before.length > ROOMS_BULK_MAX || before.some((b) => !CLEANING.includes(b.cleaning_status))) return refuse("Rien à annuler.");
  const supabase = await db();
  for (const status of CLEANING) {
    const ids = cleanIds(before.filter((b) => b.cleaning_status === status).map((b) => b.id));
    if (!ids.length) continue;
    const { error } = await supabase.from("rooms").update({ cleaning_status: status }).in("id", ids);
    if (error) return failed("undo cleaning status", error);
    await recordMany("room.cleaning", ids.map((id) => ({ entityId: id, details: { status, undo: true } })));
  }
  revalidateApp();
  return ok();
}
