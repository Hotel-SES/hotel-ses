import "server-only";
import type { Db } from "./actions-kit";

/**
 * Saves that only apply to what the person saw (optimistic concurrency). Another person,
 * or the same person on another device, may have changed or deleted the request or room
 * since this screen last loaded it: live updates can lag, and two people can click within
 * the same second. Every such write states what it expects in its own UPDATE / DELETE
 * (`.eq` on those columns), so the database applies it only if the row still matches, in
 * one statement. When no row matched, the write is refused with `stale: true`: the screen
 * says why and loads the current data (useActions `refused`). Nothing is overwritten.
 */

/** A refused write because the row changed or disappeared since the screen loaded it. */
export const stale = (error: string) => ({ success: false as const, error, stale: true as const });

const SAVED_NOTHING = "Rien n’a été enregistré";

/** Filters an UPDATE / DELETE to the rows that still hold `seen` (null compared with IS NULL). */
// eslint-disable-next-line @typescript-eslint/no-explicit-any -- the Supabase client here is untyped
export function stillAs<Q extends { eq: (column: string, value: any) => Q; is: (column: string, value: null) => Q }>(query: Q, seen: Record<string, unknown>): Q {
  let q = query;
  for (const [column, value] of Object.entries(seen)) q = value === null || value === undefined ? q.is(column, null) : q.eq(column, value);
  return q;
}

/**
 * Why a write touched nothing, for any table: `what` names the thing as people say it,
 * with its article (« Cet événement », « La fonction « Réceptionniste » »). Gone, or
 * changed since. `match` finds the row (default: its id).
 */
export async function clash(supabase: Db, table: string, match: Record<string, unknown>, what: string, feminine = false) {
  const { data } = await supabase.from(table).select("*").match(match).limit(1);
  if (!data?.length) return stale(`${what} a été supprimé${feminine ? "e" : ""} entre-temps. ${SAVED_NOTHING}.`);
  return stale(`${what} a été modifié${feminine ? "e" : ""} entre-temps. ${SAVED_NOTHING} : voici la version à jour.`);
}

/** Why a write to a request touched nothing: deleted, or changed (and how) since. */
export async function requestClash(supabase: Db, id: number) {
  const { data } = await supabase.from("reclamations").select("status").eq("id", id).maybeSingle();
  if (!data) return stale(`Cette demande a été supprimée entre-temps. ${SAVED_NOTHING}.`);
  if (data.status === "RESOLVED") return stale(`Cette demande a été résolue entre-temps. ${SAVED_NOTHING} : voici sa version à jour.`);
  return stale(`Cette demande a été modifiée entre-temps. ${SAVED_NOTHING} : voici sa version à jour.`);
}

/** Why a write to a room touched nothing: deleted, or changed since. */
export async function roomClash(supabase: Db, id: number) {
  const { data } = await supabase.from("rooms").select("room_number").eq("id", id).maybeSingle();
  if (!data) return stale(`Cette chambre a été supprimée entre-temps. ${SAVED_NOTHING}.`);
  return stale(`La chambre ${data.room_number} a été modifiée entre-temps. ${SAVED_NOTHING} : voici son état à jour.`);
}
