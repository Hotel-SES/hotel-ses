import type { Metadata } from "next";
import { WorkspaceView } from "@/components/features/work/WorkspaceView";
import { loadWorkspace } from "@/lib/server/workspace";
import { WORKSPACES } from "@/lib/workspaces";

export const metadata: Metadata = { title: "Gouvernance · Hotel SES" };

/** Housekeeping's workspace: the service's requests, and the rooms to clean. */
export default async function HousekeepingPage() {
  const workspace = WORKSPACES.housekeeping;
  const data = await loadWorkspace(workspace);
  return <WorkspaceView title={workspace.title} tickets={data.tickets} rooms={data.rooms} team={data.team} me={data.me} withRooms={workspace.rooms} />;
}
