import type { Metadata } from "next";
import { AgendaView, type AgendaViewId } from "@/components/features/calendar/AgendaView";
import { isDate, monthDates, weekDates } from "@/lib/calendar";
import { hotelParts, pad2 } from "@/lib/datetime";
import { can } from "@/lib/permissions";
import { loadAgenda } from "@/lib/server/agenda";
import { loadChatPeople } from "@/lib/server/messages";
import { requireRoute } from "@/lib/server/session";

export const metadata: Metadata = { title: "Calendrier · Hotel SES" };

const VIEWS: readonly AgendaViewId[] = ["week", "month"];

/**
 * The agenda at /calendar?view=week|month&date=YYYY-MM-DD, for everyone: one's own
 * work time (hours, day off, absence), reminders, one's own and those left by or for a
 * colleague (meetings will join them). The service's planning is /planning (chefs, HR,
 * management, IT).
 */
export default async function CalendarPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await requireRoute("/calendar");
  const params = await searchParams;
  const now = hotelParts(Date.now());
  const today = `${now.year}-${pad2(now.month)}-${pad2(now.day)}`;
  const date = isDate(params.date) ? params.date : today;
  const view = VIEWS.includes(params.view as AgendaViewId) ? (params.view as AgendaViewId) : "week";
  const dates = view === "week" ? weekDates(date) : monthDates(date);
  const canAssign = can(session.role, "reminders.assign");
  const [agenda, people] = await Promise.all([loadAgenda(dates[0], dates[dates.length - 1]), canAssign ? loadChatPeople() : Promise.resolve([])]);

  return <AgendaView view={view} date={date} dates={dates} today={today} agenda={agenda} people={people.map((p) => ({ id: p.id, full_name: p.full_name }))} />;
}
