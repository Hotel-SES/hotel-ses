import type { Metadata } from "next";
import { cookies } from "next/headers";
import { requireRoute } from "@/lib/server/session";
import { loadBlocks, loadJobs, loadProblems, loadServices } from "@/lib/server/lists";
import { suggestOtherProblems, type OtherName } from "@/lib/problems";
import { createClient } from "@/utils/supabase/server";
import { ListsClient } from "./ListsClient";

export const metadata: Metadata = { title: "Listes · Hotel SES" };

/** How far back an « Autre » counts towards a suggestion, and how often it must come up. */
const SUGGEST_DAYS = 30;
const SUGGEST_MIN = 3;

/**
 * The hotel's own lists, managed by the IT manager and the admin: which services
 * receive requests and the problems of each, the « Autre » worth adding, the job titles,
 * the blocks of the building.
 */
export default async function ListsPage() {
  await requireRoute("/admin/lists");
  const [problems, jobs, blocks, services, names] = await Promise.all([
    loadProblems(),
    loadJobs(),
    loadBlocks(),
    loadServices(),
    // names and counts only: this role reads no request
    createClient(await cookies()).rpc("other_problem_names", { p_days: SUGGEST_DAYS }),
  ]);
  if (names.error) console.error("Failed to load the « Autre » names:", names.error);
  const suggestions = suggestOtherProblems((names.data ?? []) as OtherName[], problems, SUGGEST_MIN);
  return <ListsClient problems={problems} jobs={jobs} blocks={blocks} services={services} suggestions={suggestions} suggestDays={SUGGEST_DAYS} suggestMin={SUGGEST_MIN} />;
}
