import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { WorkspaceView } from "@/components/features/work/WorkspaceView";
import { loadServices } from "@/lib/server/lists";
import { getOwnStaff, requireRoute } from "@/lib/server/session";
import { loadWorkspace } from "@/lib/server/workspace";
import { workspaceForDepartment } from "@/lib/workspaces";

export const metadata: Metadata = { title: "Mon service" };

/** The requests of the signed-in person's own service, for the services without a page of their own. */
export default async function ServicePage() {
  await requireRoute("/service");
  const me = await getOwnStaff();
  const workspace = me ? workspaceForDepartment(me.department) : undefined;
  if (!workspace) notFound();
  const [data, services] = await Promise.all([loadWorkspace(workspace), loadServices()]);
  const title = services.find((s) => s.code === workspace.department)?.name ?? workspace.title;
  return <WorkspaceView title={title} department={workspace.department} tickets={data.tickets} rooms={data.rooms} team={data.team} me={data.me} withRooms={workspace.rooms} />;
}
