import type { Metadata } from "next";
import { WorkspaceView } from "@/components/features/work/WorkspaceView";
import { loadWorkspace } from "@/lib/server/workspace";
import { WORKSPACES } from "@/lib/workspaces";

export const metadata: Metadata = { title: "Gouvernance" };

export default async function HousekeepingPage({ searchParams }: PageProps<"/housekeeping">) {
  const onRooms = (await searchParams).onglet === "chambres";
  const workspace = WORKSPACES.housekeeping;
  const data = await loadWorkspace(workspace);
  return <WorkspaceView key={onRooms ? "rooms" : "requests"} startOnRooms={onRooms} title={workspace.title} department={workspace.department} tickets={data.tickets} sent={data.sent} rooms={data.rooms} moves={data.moves} underRepair={data.underRepair} team={data.team} me={data.me} withRooms={workspace.rooms} />;
}
