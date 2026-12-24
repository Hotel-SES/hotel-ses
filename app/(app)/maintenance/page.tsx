import type { Metadata } from "next";
import { WorkspaceView } from "@/components/features/work/WorkspaceView";
import { loadWorkspace } from "@/lib/server/workspace";
import { WORKSPACES } from "@/lib/workspaces";

export const metadata: Metadata = { title: "Maintenance" };

/** The technical team's workspace: the service's requests, to take in charge and resolve. */
export default async function MaintenancePage() {
  const workspace = WORKSPACES.maintenance;
  const data = await loadWorkspace(workspace);
  return <WorkspaceView title={workspace.title} department={workspace.department} tickets={data.tickets} rooms={data.rooms} team={data.team} me={data.me} accounts={data.accounts} withRooms={workspace.rooms} />;
}
