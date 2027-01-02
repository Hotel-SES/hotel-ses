import type { Metadata } from "next";
import { isDate } from "@/lib/calendar";
import { toHotelDateTimeValue } from "@/lib/datetime";
import { FLOOR_REPORT_PATH, latestPerDay } from "@/lib/floor-report";
import { itemsOfReport } from "@/lib/lost-items";
import { can } from "@/lib/permissions";
import { loadDayReports, loadReportItems, loadSignedDays } from "@/lib/server/floor-reports";
import { requireRoute } from "@/lib/server/session";
import { loadHotelData } from "@/utils/loadHotelData";
import { FloorReportClient } from "./FloorReportClient";

export const metadata: Metadata = { title: "Rapport étages" };

export default async function FloorReportPage({ searchParams }: PageProps<"/rapport-etages">) {
  const session = await requireRoute(FLOOR_REPORT_PATH);
  const today = toHotelDateTimeValue(Date.now()).slice(0, 10);
  const { jour } = await searchParams;
  const day = isDate(jour) ? jour : today;
  const mayWrite = can(session.rights, "floor_reports.write") && day === today;
  const [reports, past, items, hotel] = await Promise.all([loadDayReports(day), loadSignedDays(), loadReportItems(day), mayWrite ? loadHotelData({ rooms: true }) : null]);
  return <FloorReportClient key={day} day={day} isToday={day === today} reports={reports} past={latestPerDay(past)} items={itemsOfReport(items, day)} rooms={hotel?.rooms ?? null} mayReturn={can(session.rights, "lost_items.return")} />;
}
