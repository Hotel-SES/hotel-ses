import type { Metadata } from "next";
import { headers } from "next/headers";
import { CalendarView, type CalendarViewId } from "@/components/features/calendar/CalendarView";
import { isDate, monthDates, weekDates } from "@/lib/calendar";
import { hotelParts, pad2 } from "@/lib/datetime";
import { can } from "@/lib/permissions";
import { loadCalendar } from "@/lib/server/calendar";
import { requireRoute } from "@/lib/server/session";

export const metadata: Metadata = { title: "Emploi du temps" };

const VIEWS: readonly CalendarViewId[] = ["day", "week", "month"];

/**
 * Work time at /planning?view=day|week|month&date=YYYY-MM-DD: who is working, who
 * is available and who is away, one planning with a service filter. Every service for
 * HR, management, the IT manager and the admin; a chef de service sees and plans their
 * own. HR (and the admin) plan every service; management and IT only read. Everyone's
 * own hours are in their calendar (/calendar). Without `view`: the day on a phone, else the week.
 */
export default async function PlanningPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await requireRoute("/planning");
  const params = await searchParams;
  const now = hotelParts(Date.now());
  const today = `${now.year}-${pad2(now.month)}-${pad2(now.day)}`;
  const date = isDate(params.date) ? params.date : today;
  const phone = /Mobi/.test((await headers()).get("user-agent") ?? "");
  const view = VIEWS.includes(params.view as CalendarViewId) ? (params.view as CalendarViewId) : phone ? "day" : "week";

  const dates = view === "day" ? [date] : view === "week" ? weekDates(date) : monthDates(date);
  const calendar = await loadCalendar(session, dates[0], dates[dates.length - 1]);

  return (
    <CalendarView
      view={view}
      date={date}
      dates={dates}
      today={today}
      now={`${pad2(now.hour)}:${pad2(now.minute)}`}
      people={calendar.people}
      data={{ usual: calendar.usual, entries: calendar.entries, absences: calendar.absences }}
      canEdit={can(session.rights, "planning.edit") || calendar.scope === "service"}
    />
  );
}
