import "server-only";
import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { createClient } from "@/utils/supabase/server";
import type { ActivityAction } from "@/lib/activity";
import { isRole, type Role } from "@/lib/roles";
import { getOwnStaff, getSession } from "./session";
import { createAdminClient } from "@/utils/supabase/admin";

export async function db() {
  return createClient(await cookies());
}

export type Db = Awaited<ReturnType<typeof db>>;

export function ok<T = undefined>(data?: T) {
  return { success: true as const, data: data as T, error: undefined };
}

export function failed(what: string, error: { message: string }) {
  console.error(`Failed to ${what}:`, error);
  return { success: false as const, error: error.message };
}

export const refuse = (error: string) => ({ success: false as const, error });

async function actor() {
  const [session, staff] = await Promise.all([getSession(), getOwnStaff()]);
  return session && staff ? { actor_user_id: session.userId, actor_staff_id: staff.id, actor_name: staff.fullName } : null;
}

export async function record(
  action: ActivityAction,
  entityId?: number | string | null,
  details: Record<string, unknown> = {},
  onBehalfOf?: { id: number; name: string } | null
) {
  const who = await actor();
  if (!who) return;
  const { error } = await createAdminClient().from("activity_log").insert({
    ...who,
    action,
    entity: action.slice(0, action.indexOf(".")),
    entity_id: entityId === null || entityId === undefined ? null : String(entityId),
    details,
    on_behalf_of_staff_id: onBehalfOf?.id ?? null,
    on_behalf_of_name: onBehalfOf?.name ?? null,
  });
  if (error) console.error(`Failed to record activity ${action}:`, error);
}

export async function recordMany(action: ActivityAction, lines: readonly { entityId: number | string; details?: Record<string, unknown> }[]) {
  if (!lines.length) return;
  const who = await actor();
  if (!who) return;
  const entity = action.slice(0, action.indexOf("."));
  const { error } = await createAdminClient()
    .from("activity_log")
    .insert(lines.map((l) => ({ ...who, action, entity, entity_id: String(l.entityId), details: l.details ?? {} })));
  if (error) console.error(`Failed to record activity ${action} (${lines.length} lines):`, error);
}

export function revalidateApp() {
  revalidatePath("/", "layout");
}

export async function offeredJob(supabase: Db, job: string, department: string): Promise<{ access: Role } | { refusal: string }> {
  const { data, error } = await supabase.from("list_items").select("department, access_role").eq("list", "job").eq("code", job).is("archived_at", null).maybeSingle();
  if (error) console.error("Failed to check the fonction:", error);
  if (!data || !isRole(data.access_role)) return { refusal: "Cette fonction n’est pas dans la liste des fonctions." };
  if (data.department !== department) return { refusal: "Cette fonction n’est pas une fonction de ce service." };
  const { data: service } = await supabase.from("departments").select("code").eq("code", department).is("archived_at", null).maybeSingle();
  if (!service) return { refusal: "Ce service n’est pas dans la liste des services." };
  return { access: data.access_role };
}

export async function blockRefusal(supabase: Db, block: string, keep?: string | null): Promise<string | null> {
  if (block === keep) return null;
  const { data, error } = await supabase.from("list_items").select("id").eq("list", "block").eq("code", block).is("archived_at", null).maybeSingle();
  if (error) console.error("Failed to check the block:", error);
  return data ? null : "Ce bloc n’est pas dans la liste des blocs.";
}
