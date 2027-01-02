import type { Metadata } from "next";
import { cookies } from "next/headers";
import { requireRoute } from "@/lib/server/session";
import { loadBlocks, loadChannels, loadDeadlines, loadGuestServiceTypes, loadJobs, loadProblems, loadServices } from "@/lib/server/lists";
import { can } from "@/lib/permissions";
import { suggestOtherProblems, type OtherName } from "@/lib/problems";
import { createClient } from "@/utils/supabase/server";
import { loadHotelData } from "@/utils/loadHotelData";
import { ConfigClient } from "./ConfigClient";

export const metadata: Metadata = { title: "Configuration" };

const SUGGEST_DAYS = 30;
const SUGGEST_MIN = 3;

export default async function ConfigPage() {
  const session = await requireRoute("/admin/config");
  const rooms = can(session.rights, "rooms.inventory");
  const [problems, jobs, blocks, channels, guestServices, services, deadlines, names, hotel] = await Promise.all([
    loadProblems(),
    loadJobs(),
    loadBlocks(),
    loadChannels(),
    loadGuestServiceTypes(),
    loadServices(),
    loadDeadlines(),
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
      guestServices={guestServices}
      services={services}
      deadlines={deadlines}
      suggestions={suggestions}
      suggestDays={SUGGEST_DAYS}
      suggestMin={SUGGEST_MIN}
    />
  );
}
