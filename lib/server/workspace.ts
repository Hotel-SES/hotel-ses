import "server-only";
import { cookies } from "next/headers";
import type { HotelRoom, Reclamation } from "@/utils/roomsData";
import { TICKET_SELECT } from "@/utils/loadHotelData";
import { createClient } from "@/utils/supabase/server";
import { DAY_MS } from "@/lib/datetime";
import { teamAccountRole, type Workspace } from "@/lib/workspaces";
import { getOwnStaff, requireRoute } from "./session";

export interface TeamMember {
  id: number;
  full_name: string;
  role: string;
  is_present: boolean;
  /** The chef de service; one per service. */
  is_supervisor: boolean;
  username: string | null;
  app_role: string | null;
}

/**
 * What a team workspace shows: the service's open requests and those resolved in the
 * last day, its members, and (housekeeping) the rooms that are not clean. Throws when
 * a source fails, so the page shows its error state instead of an empty list.
 */
export async function loadWorkspace(workspace: Workspace) {
  const session = await requireRoute(workspace.path);
  const supabase = createClient(await cookies());
  const since = new Date(Date.now() - DAY_MS).toISOString();
  const [tickets, team, rooms, me] = await Promise.all([
    supabase.from("reclamations").select(TICKET_SELECT).eq("department", workspace.department).or(`status.neq.RESOLVED,resolved_at.gte.${since}`).order("created_at", { ascending: true }),
    supabase.from("staff").select("id, full_name, role, is_present, is_supervisor, username, app_role").eq("department", workspace.department).eq("is_active", true).order("is_supervisor", { ascending: false }).order("full_name"),
    workspace.rooms ? supabase.from("rooms").select("*").neq("cleaning_status", "CLEAN").order("room_number") : null,
    getOwnStaff(),
  ]);
  const failed = tickets.error ?? team.error ?? rooms?.error;
  if (failed) throw new Error(`Could not load the ${workspace.id} workspace: ${failed.message}`);

  const accountRole = teamAccountRole(workspace.department, session.role, me);
  const inTeam = Boolean(me && me.department === workspace.department);
  return {
    tickets: (tickets.data ?? []) as unknown as Reclamation[],
    team: (team.data ?? []) as TeamMember[],
    rooms: ((rooms?.data ?? []) as HotelRoom[]),
    me: {
      /** The signed-in employee when they are a member of this team, else null (the admin). */
      staffId: inTeam ? me!.id : null,
      /** May act on behalf of team members: a team lead, or the admin. */
      lead: session.role === "admin" || Boolean(inTeam && me!.isSupervisor),
    },
    /** Set when they manage the team's accounts: the service, and the access they may give. */
    accounts: accountRole ? { department: workspace.department, role: accountRole } : null,
  };
}
