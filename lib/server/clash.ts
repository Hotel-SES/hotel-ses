import "server-only";
import type { Db } from "./actions-kit";

export const stale = (error: string) => ({ success: false as const, error, stale: true as const });

const SAVED_NOTHING = "Rien n’a été enregistré";

export function stillAs<Q extends { eq: (column: string, value: any) => Q; is: (column: string, value: null) => Q }>(query: Q, seen: Record<string, unknown>): Q {
  let q = query;
  for (const [column, value] of Object.entries(seen)) q = value === null || value === undefined ? q.is(column, null) : q.eq(column, value);
  return q;
}

export async function clash(supabase: Db, table: string, match: Record<string, unknown>, what: string, feminine = false) {
  const { data } = await supabase.from(table).select("*").match(match).limit(1);
  if (!data?.length) return stale(`${what} a été supprimé${feminine ? "e" : ""} entre-temps. ${SAVED_NOTHING}.`);
  return stale(`${what} a été modifié${feminine ? "e" : ""} entre-temps. ${SAVED_NOTHING} : voici la version à jour.`);
}

export async function requestClash(supabase: Db, id: number) {
  const { data } = await supabase.from("reclamations").select("status").eq("id", id).maybeSingle();
  if (!data) return stale(`Elle a été supprimée entre-temps. ${SAVED_NOTHING}.`);
  if (data.status === "RESOLVED") return stale(`Elle a été résolue entre-temps. ${SAVED_NOTHING} : voici sa version à jour.`);
  return stale(`Elle a été modifiée entre-temps. ${SAVED_NOTHING} : voici sa version à jour.`);
}

export async function roomClash(supabase: Db, id: number) {
  const { data } = await supabase.from("rooms").select("room_number").eq("id", id).maybeSingle();
  if (!data) return stale(`Cette chambre a été supprimée entre-temps. ${SAVED_NOTHING}.`);
  return stale(`La chambre ${data.room_number} a été modifiée entre-temps. ${SAVED_NOTHING} : voici son état à jour.`);
}
