import type { Metadata } from "next";
import { cookies } from "next/headers";
import { requireRoute } from "@/lib/server/session";
import { loadBlocks, loadChannels, loadDeadlines, loadJobs, loadProblems, loadServices } from "@/lib/server/lists";
import { can } from "@/lib/permissions";
import { suggestOtherProblems, type OtherName } from "@/lib/problems";
import { createClient } from "@/utils/supabase/server";
import { loadHotelData } from "@/utils/loadHotelData";
import { ConfigClient } from "./ConfigClient";

export const metadata: Metadata = { title: "Configuration" };

/** How far back an « Autre » counts towards a suggestion, and how often it must come up. */
const SUGGEST_DAYS = 30;
const SUGGEST_MIN = 3;

/**
 * « Configuration » (/admin/config?tab=…): how the hotel is set up, one tab per thing.
 * The IT manager and the admin: services, fonctions (each in a service, with the access
 * it gives), the problems of each service, the deadlines, the channels of marketing
 * events. The admin also: the rooms and the blocks of the building.
 */
export default async function ConfigPage() {
  const session = await requireRoute("/admin/config");
  const rooms = can(session.rights, "rooms.inventory");
  const [problems, jobs, blocks, channels, services, deadlines, names, hotel] = await Promise.all([
    loadProblems(),
    loadJobs(),
    loadBlocks(),
    loadChannels(),
    loadServices(),
    loadDeadlines(),
    // names and counts only: this role reads no request
    createClient(await cookies()).rpc("other_problem_names", { p_days: SUGGEST_DAYS }),
    rooms ? loadHotelData({ rooms: true }) : null,
  ]);
  if (names.error) console.error("Failed to load the « Autre » names:", names.error);
  const suggestions = suggestOtherProblems((names.data ?? []) as OtherName[], problems, SUGGEST_MIN);
  return (
    <ConfigClient
      rooms={hotel?.rooms ?? null}
      problems={problems}
      jobs={jobs}
      blocks={blocks}
      channels={channels}
      services={services}
      deadlines={deadlines}
      suggestions={suggestions}
      suggestDays={SUGGEST_DAYS}
      suggestMin={SUGGEST_MIN}
    />
  );
}
