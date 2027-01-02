import "server-only";
import { cookies } from "next/headers";
import type { HotelRoom, Reclamation } from "@/utils/roomsData";
import { TICKET_SELECT } from "@/utils/loadHotelData";
import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import { isOutOfService } from "@/lib/rooms";
import { DAY_MS } from "@/lib/datetime";
import { can } from "@/lib/permissions";
import { FAULT_SERVICE, teamAccountRole, type Workspace } from "@/lib/workspaces";
import { loadOpenMoves } from "./room-moves";
import { getOwnStaff, requireRoute } from "./session";

const SENT_DAYS = 7;

export interface TeamMember {
  id: number;
  full_name: string;
  role: string;
  is_present: boolean;
  is_supervisor: boolean;
  username: string | null;
  app_role: string | null;
  approval_requested_at: string | null;
}

async function roomsUnderRepair(roomIds: number[]): Promise<number[]> {
  if (!roomIds.length) return [];
  const { data, error } = await createAdminClient().from("reclamations").select("room_id").eq("department", FAULT_SERVICE).neq("status", "RESOLVED").in("room_id", roomIds);
  if (error) throw new Error(`Could not load the open interventions: ${error.message}`);
  return [...new Set(data.map((t) => t.room_id as number))];
}

export async function loadWorkspace(workspace: Workspace) {
  const session = await requireRoute(workspace.path);
  const supabase = createClient(await cookies());
  const me = await getOwnStaff();
  const sentSince = new Date(Date.now() - SENT_DAYS * DAY_MS).toISOString();
  const [tickets, team, rooms, sent, moves] = await Promise.all([
    supabase.from("reclamations").select(TICKET_SELECT).eq("department", workspace.department).neq("status", "RESOLVED").order("created_at", { ascending: true }),
    supabase.from("staff").select("id, full_name, role, is_present, is_supervisor, username, app_role, approval_requested_at").eq("department", workspace.department).or("is_active.eq.true,approval_requested_at.not.is.null").order("is_supervisor", { ascending: false }).order("full_name"),
    workspace.rooms ? supabase.from("rooms").select("*").or("cleaning_status.neq.CLEAN,out_of_service_at.not.is.null").order("room_number") : null,
    workspace.rooms && me && can(session.rights, "requests.report")
      ? supabase.from("reclamations").select(TICKET_SELECT).eq("department", FAULT_SERVICE).eq("created_by_staff_id", me.id).or(`status.neq.RESOLVED,resolved_at.gte.${sentSince}`).order("created_at", { ascending: false })
      : null,
    workspace.rooms ? loadOpenMoves() : [],
  ]);
  const failed = tickets.error ?? team.error ?? rooms?.error ?? sent?.error;
  if (failed) throw new Error(`Could not load the ${workspace.id} workspace: ${failed.message}`);

  const people = (team.data ?? []) as TeamMember[];
  const roomRows = (rooms?.data ?? []) as HotelRoom[];
  const accountRole = teamAccountRole(workspace.department, session.role, me);
  const inTeam = Boolean(me && me.department === workspace.department);
  return {
    tickets: (tickets.data ?? []) as unknown as Reclamation[],
    sent: (sent?.data ?? []) as unknown as Reclamation[],
    team: people.filter((m) => !m.approval_requested_at),
    awaiting: people.filter((m) => m.approval_requested_at),
    rooms: roomRows,
    moves,
    underRepair: await roomsUnderRepair(roomRows.filter(isOutOfService).map((r) => r.id)),
    me: {
      staffId: inTeam ? me!.id : null,
      lead: session.role === "admin" || Boolean(inTeam && me!.isSupervisor),
    },
    accounts: accountRole ? { department: workspace.department, role: accountRole } : null,
  };
}
