import type { Metadata } from "next";
import { WorkspaceView } from "@/components/features/work/WorkspaceView";
import { loadWorkspace } from "@/lib/server/workspace";
import { WORKSPACES } from "@/lib/workspaces";

export const metadata: Metadata = { title: "Gouvernance" };

/** Housekeeping's workspace: the service's requests, the interventions sent to maintenance, and the rooms to clean. */
export default async function HousekeepingPage() {
  const workspace = WORKSPACES.housekeeping;
  const data = await loadWorkspace(workspace);
  return <WorkspaceView title={workspace.title} department={workspace.department} tickets={data.tickets} sent={data.sent} rooms={data.rooms} underRepair={data.underRepair} team={data.team} me={data.me} withRooms={workspace.rooms} />;
}
