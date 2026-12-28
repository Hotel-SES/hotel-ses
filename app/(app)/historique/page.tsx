import type { Metadata } from "next";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { can } from "@/lib/permissions";
import { historyScope } from "@/lib/server/history";
import { loadServices } from "@/lib/server/lists";
import { requireRoute } from "@/lib/server/session";
import { WORKSPACES } from "@/lib/workspaces";
import { createClient } from "@/utils/supabase/server";
import { HistoryClient, type HistoryPerson } from "./HistoryClient";

export const metadata: Metadata = { title: "Historique" };

/** The finished work, with what was done each time: one's own, the team's for its chef, every service's in tabs for whoever sees every request. */
export default async function HistoryPage() {
  const session = await requireRoute("/historique");
  const scope = await historyScope(session);
  if (!scope) notFound();
  const [services, people] = await Promise.all([scope.sees === "services" ? loadServices() : [], scope.sees === "own" ? [] : loadPeople(scope.sees === "team" ? scope.department : undefined)]);

  // the services with a page of their own carry its name, as in the menu, and come first
  const pages = Object.values(WORKSPACES);
  const rank = (code: string) => pages.findIndex((w) => w.department === code) >>> 0;
  const named = services.map((s) => ({ code: s.code, name: pages.find((w) => w.department === s.code)?.title ?? s.name, listed: s.receives_requests && !s.archived_at }));
  named.sort((a, b) => rank(a.code) - rank(b.code));

  return <HistoryClient services={named} people={people} mayReopen={scope.sees === "team" || can(session.rights, "requests.resolve")} />;
}

/** The people whose work can be picked out, of one service or of all. */
async function loadPeople(department?: string): Promise<HistoryPerson[]> {
  let query = createClient(await cookies()).from("staff").select("id, full_name, department").eq("is_active", true).is("approval_requested_at", null);
  if (department) query = query.eq("department", department);
  const { data, error } = await query.order("full_name");
  if (error) throw new Error(`Could not load the people of the history: ${error.message}`);
  return data as HistoryPerson[];
}
