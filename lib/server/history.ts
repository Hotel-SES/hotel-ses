import "server-only";
import { can } from "@/lib/permissions";
import { WORKSPACES, isTeamMember, workspaceForDepartment } from "@/lib/workspaces";
import { getOwnStaff, type Session } from "./session";

/**
 * Whose finished work someone sees on « Historique »: every service's (`services`: whoever
 * sees every request), their team's (`team`: a chef de service) or their own (`own`).
 */
export type HistoryScope = { sees: "services" } | { sees: "team"; department: string } | { sees: "own"; department: string; staffId: number | null };

/** Null when they have no finished work to see. */
export async function historyScope(session: Session): Promise<HistoryScope | null> {
  if (can(session.rights, "requests.view")) return { sees: "services" };
  const me = await getOwnStaff();
  const workspace = Object.values(WORKSPACES).find((w) => can(session.rights, w.capability)) ?? (me && can(session.rights, "service.work") ? workspaceForDepartment(me.department) : undefined);
  if (!workspace) return null;
  if (me?.isSupervisor && isTeamMember(me, workspace)) return { sees: "team", department: workspace.department };
  return { sees: "own", department: workspace.department, staffId: me?.id ?? null };
}
