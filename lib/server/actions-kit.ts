import "server-only";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { createClient } from "@/utils/supabase/server";
import type { ActivityAction } from "@/lib/activity";
import { getSession } from "./session";

/**
 * Helpers shared by the server-action files. Kept out of "use server" files on
 * purpose: every exported async function there is a public endpoint.
 */

/** Supabase client bound to this request's cookies (the signed-in user's session). */
export async function db() {
  return createClient(await cookies());
}

export type Db = Awaited<ReturnType<typeof db>>;

/** Standard success result; `data` is the written row when the caller needs it. */
export function ok<T = undefined>(data?: T) {
  return { success: true as const, data: data as T, error: undefined };
}

/** Logs a failed write and returns the standard failure result. */
export function failed(what: string, error: { message: string }) {
  console.error(`Failed to ${what}:`, error);
  return { success: false as const, error: error.message };
}

/** A refusal with a message for people (validation, business rule). */
export const refuse = (error: string) => ({ success: false as const, error });

/**
 * Writes one line of the activity log: who did what, to what, and on whose behalf.
 * Call it once an action has succeeded. The database fills in the account, its
 * employee and the time, and refuses a line written in someone else's name.
 * A failure here is logged and does not undo the action that already happened.
 */
export async function record(
  action: ActivityAction,
  entityId?: number | string | null,
  details: Record<string, unknown> = {},
  onBehalfOf?: { id: number; name: string } | null
) {
  const session = await getSession();
  if (!session) return;
  const supabase = await db();
  const { error } = await supabase.from("activity_log").insert({
    actor_name: session.displayName || session.username,
    action,
    entity: action.slice(0, action.indexOf(".")),
    entity_id: entityId === null || entityId === undefined ? null : String(entityId),
    details,
    on_behalf_of_staff_id: onBehalfOf?.id ?? null,
    on_behalf_of_name: onBehalfOf?.name ?? null,
  });
  if (error) console.error(`Failed to record activity ${action}:`, error);
}

/** After a write: every page under the root layout renders fresh data on its next visit (and the client router cache is dropped). */
export function revalidateApp() {
  revalidatePath("/", "layout");
}

/**
 * Why an employee may not be given this job, or null: it must be a job title of
 * « Listes » still offered. `keep`: the job they already have stays allowed, even
 * archived. The database checks the same (trigger staff_job_offered).
 */
export async function jobRefusal(supabase: Db, job: string, keep?: string | null): Promise<string | null> {
  if (job === keep) return null;
  const { data, error } = await supabase.from("list_items").select("id").eq("list", "job").eq("code", job).is("archived_at", null).maybeSingle();
  if (error) console.error("Failed to check the job title:", error);
  return data ? null : "Cette fonction n’est pas dans la liste des fonctions.";
}

/** Why a room may not go in this block, or null: a block of « Listes » still offered (`keep`: its current one). The database checks the same (trigger rooms_block_offered). */
export async function blockRefusal(supabase: Db, block: string, keep?: string | null): Promise<string | null> {
  if (block === keep) return null;
  const { data, error } = await supabase.from("list_items").select("id").eq("list", "block").eq("code", block).is("archived_at", null).maybeSingle();
  if (error) console.error("Failed to check the block:", error);
  return data ? null : "Ce bloc n’est pas dans la liste des blocs.";
}
