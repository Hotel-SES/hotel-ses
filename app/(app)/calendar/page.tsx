import type { Metadata } from "next";
import { cookies } from "next/headers";
import { AgendaView, type AgendaViewId } from "@/components/features/calendar/AgendaView";
import { AGENDA_VIEW_COOKIE, isDate, monthDates, weekDates } from "@/lib/calendar";
import { hotelParts, pad2 } from "@/lib/datetime";
import { canCreateEvents, eventRights, parseLayers, visibleLayers } from "@/lib/events";
import { can } from "@/lib/permissions";
import { loadAgenda } from "@/lib/server/agenda";
import { loadChannels, orEmpty } from "@/lib/server/lists";
import { loadChatPeople } from "@/lib/server/messages";
import { getOwnStaff, requireRoute } from "@/lib/server/session";

export const metadata: Metadata = { title: "Calendrier · Hotel SES" };

const VIEWS: readonly AgendaViewId[] = ["week", "month"];

/**
 * The calendar at /calendar?view=week|month&date=YYYY-MM-DD&layers=mine,service,hotel,marketing,
 * for everyone: one's own work time (hours, day off, absence) and reminders, the events
 * of one's service, of the hotel and, for direction, marketing (lib/events.ts). `event=<id>` opens one (the link of
 * its notification). The service's planning is /planning (chefs, HR, management, IT).
 */
export default async function CalendarPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await requireRoute("/calendar");
  const params = await searchParams;
  const now = hotelParts(Date.now());
  const today = `${now.year}-${pad2(now.month)}-${pad2(now.day)}`;
  const date = isDate(params.date) ? params.date : today;
  // the view in the address, else the one last chosen on this device, else the week
  const saved = (await cookies()).get(AGENDA_VIEW_COOKIE)?.value;
  const view = [params.view, saved].find((v): v is AgendaViewId => VIEWS.includes(v as AgendaViewId)) ?? "week";
  const dates = view === "week" ? weekDates(date) : monthDates(date);
  const rights = eventRights(session.rights, await getOwnStaff());
  const canAssign = can(session.rights, "reminders.assign");
  const [agenda, directory, channels] = await Promise.all([
    loadAgenda(dates[0], dates[dates.length - 1]),
    canAssign || canCreateEvents(rights) ? loadChatPeople() : Promise.resolve([]),
    // the channels of marketing events: only those who see that layer
    rights.marketing ? orEmpty(loadChannels()) : Promise.resolve([]),
  ]);
  const everyone = directory.map((p) => ({ id: p.id, full_name: p.full_name }));
  const opened = Number(params.event);

  return (
    <AgendaView
      view={view}
      date={date}
      dates={dates}
      today={today}
      agenda={agenda}
      people={canAssign ? everyone : []}
      colleagues={canCreateEvents(rights) ? everyone : []}
      channels={channels}
      layers={parseLayers(params.layers, visibleLayers(rights))}
      rights={rights}
      openEvent={Number.isInteger(opened) && opened > 0 ? opened : null}
    />
  );
}
