import type { Metadata } from "next";
import { cookies } from "next/headers";
import { loadReportReaders } from "@/lib/server/reports";
import { getOwnStaffId, requireRoute } from "@/lib/server/session";
import { can } from "@/lib/permissions";
import { ROLE_BADGE } from "@/lib/roles";
import { hotelParts, pad2 } from "@/lib/datetime";
import type { StayFacts } from "@/lib/analytics";
import { createClient } from "@/utils/supabase/server";
import { loadHotelData } from "@/utils/loadHotelData";
import { AnalyticsClient } from "./AnalyticsClient";

export const metadata: Metadata = { title: "Analyses" };

export default async function AnalyticsPage() {
  const session = await requireRoute("/analytics");
  const withStaff = can(session.rights, "analytics.staff");
  const withRooms = can(session.rights, "analytics.rooms");
  const [data, stays, readers] = await Promise.all([
    loadHotelData({ rooms: true, tickets: true, staff: withStaff, departments: true }),
    withRooms ? loadStays() : Promise.resolve([] as StayFacts[]),
    getOwnStaffId().then(loadReportReaders),
  ]);
  const now = hotelParts(Date.now());

  return (
    <AnalyticsClient
      exportedBy={`${session.displayName}, ${ROLE_BADGE[session.role].code}`}
      today={`${now.year}-${pad2(now.month)}-${pad2(now.day)}`}
      rooms={data.rooms}
      tickets={data.reclamationsList}
      staff={data.staffList}
      departments={data.departmentsList}
      stays={stays}
      readers={readers}
    />
  );
}

async function loadStays(): Promise<StayFacts[]> {
  const supabase = createClient(await cookies());
  const { data, error } = await supabase.from("residents").select("room_id, check_in_date, check_out_date");
  if (error) throw new Error(`Could not load stays: ${error.message}`);
  return (data ?? []) as StayFacts[];
}
