import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { TeamAccounts } from "@/components/features/work/TeamAccounts";
import { loadWorkspace } from "@/lib/server/workspace";
import { WORKSPACES } from "@/lib/workspaces";

export const metadata: Metadata = { title: "Comptes de l’équipe" };

/** The service technique's accounts, for its chef (and the administrator). */
export default async function TeamAccountsPage() {
  const workspace = WORKSPACES.maintenance;
  const { accounts, team, awaiting, me } = await loadWorkspace(workspace);
  if (!accounts) redirect(workspace.path);
  return <TeamAccounts department={accounts.department} role={accounts.role} team={team} awaiting={awaiting} staffId={me.staffId} />;
}
