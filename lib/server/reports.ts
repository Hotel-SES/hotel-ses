import "server-only";
import { createAdminClient } from "@/utils/supabase/admin";

/** Who the report can be sent to: the direction and HR, while their access opens Analyses. */
const READERS = ["gm", "rh"];

export type ReportReader = { id: number; full_name: string; username: string | null; app_role: string };

export async function loadReportReaders(exceptStaffId: number | null): Promise<ReportReader[]> {
  const admin = createAdminClient();
  const [{ data: roles, error: rolesError }, { data: people, error }] = await Promise.all([
    admin.from("role_capabilities").select("role").eq("capability", "analytics.view").in("role", READERS),
    admin.from("staff").select("id, full_name, username, app_role").in("app_role", READERS).eq("is_active", true).order("app_role").order("full_name"),
  ]);
  if (rolesError || error) console.error("Failed to read who the report can go to:", rolesError ?? error);
  const open = new Set((roles ?? []).map((r) => r.role as string));
  return ((people ?? []) as ReportReader[]).filter((p) => open.has(p.app_role) && p.id !== exceptStaffId);
}
