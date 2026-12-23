import type { Metadata } from "next";
import { AgendaView } from "@/components/features/calendar/AgendaView";
import { isDate, monthDates, weekDates } from "@/lib/calendar";
import { hotelParts, pad2 } from "@/lib/datetime";
import { eventRights } from "@/lib/events";
import { loadMarketingAgenda } from "@/lib/server/agenda";
import { loadChannels, orEmpty } from "@/lib/server/lists";
import { loadChatPeople } from "@/lib/server/messages";
import { getOwnStaff, requireRoute } from "@/lib/server/session";

export const metadata: Metadata = { title: "Calendrier éditorial" };

/**
 * The editorial calendar at /marketing/calendar?view=month|week&date=YYYY-MM-DD: the Marketing
 * layer of the calendar on its own page, each publication with its channel and status.
 */
export default async function EditorialCalendarPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const session = await requireRoute("/marketing/calendar");
  const params = await searchParams;
  const now = hotelParts(Date.now());
  const today = `${now.year}-${pad2(now.month)}-${pad2(now.day)}`;
  const date = isDate(params.date) ? params.date : today;
  const view = params.view === "week" ? "week" : "month";
  const dates = view === "week" ? weekDates(date) : monthDates(date);
  const rights = eventRights(session.rights, await getOwnStaff());
  const [agenda, directory, channels] = await Promise.all([
    loadMarketingAgenda(dates[0], dates[dates.length - 1]),
    rights.manage ? loadChatPeople() : Promise.resolve([]),
    orEmpty(loadChannels()),
  ]);

  return (
    <AgendaView
      editorial
      view={view}
      date={date}
      dates={dates}
      today={today}
      agenda={agenda}
      people={[]}
      colleagues={directory.map((p) => ({ id: p.id, full_name: p.full_name }))}
      channels={channels}
      layers={["marketing"]}
      rights={rights}
      openEvent={null}
    />
  );
}
