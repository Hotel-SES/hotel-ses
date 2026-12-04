import "server-only";
import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { addDays, dayPlan, indexCalendar, type Absence, type DayEntry, type DayPlan, type UsualDay } from "@/lib/calendar";
import { hotelWallTimeToISO } from "@/lib/datetime";
import { isAlertDays, type CalendarEvent } from "@/lib/events";
import type { Reminder } from "@/lib/reminders";
import { getOwnStaff } from "./session";

type Row = Omit<Reminder, "for_name" | "by_name"> & { recipient: { full_name: string } | null; author: { full_name: string } | null };
type EventRow = Omit<CalendarEvent, "by_name" | "people" | "alerts"> & {
  author: { full_name: string } | null;
  people: { staff: { id: number; full_name: string } | null }[];
  alerts: { days_before: number }[];
};

export interface Agenda {
  staffId: number | null;
  reminders: Reminder[];
  /** Shared events of the period that the person may see (the hotel's, their service's, those they are concerned by). */
  events: CalendarEvent[];
  /** The person's own work time per day (from their service's planning); empty when nothing is planned for them at all. */
  work: Record<string, DayPlan>;
}

/** The person's own planning, day by day: hours, a day off, or an absence. */
async function loadOwnWork(staffId: number, from: string, to: string): Promise<Record<string, DayPlan>> {
  const supabase = createClient(await cookies());
  const [usual, entries, absences] = await Promise.all([
    supabase.from("work_schedule").select("staff_id, weekday, start_time, end_time").eq("staff_id", staffId),
    supabase.from("shift_entries").select("staff_id, work_date, is_day_off, planned_start, planned_end, actual_start, actual_end, note").eq("staff_id", staffId).gte("work_date", from).lte("work_date", to),
    supabase.from("absences").select("id, staff_id, starts_on, ends_on, kind, note").eq("staff_id", staffId).lte("starts_on", to).gte("ends_on", from),
  ]);
  const failed = usual.error ?? entries.error ?? absences.error;
  if (failed) throw new Error(`Could not load the work time: ${failed.message}`);
  // nobody planned this person: say nothing rather than "day off" every day
  const rows = { usual: (usual.data ?? []) as UsualDay[], entries: (entries.data ?? []) as DayEntry[], absences: (absences.data ?? []) as Absence[] };
  if (!rows.usual.length && !rows.entries.length && !rows.absences.length) return {};
  const index = indexCalendar(rows);
  const work: Record<string, DayPlan> = {};
  for (let day = from; day <= to; day = addDays(day, 1)) work[day] = dayPlan(index, staffId, day);
  return work;
}

/** Shared events overlapping the hotel days from–to; the row rules keep those the person may not see. */
async function loadEvents(from: string, to: string): Promise<CalendarEvent[]> {
  const supabase = createClient(await cookies());
  const { data, error } = await supabase
    .from("calendar_events")
    .select(
      "id, layer, department, title, note, starts_at, ends_at, all_day, created_by_staff_id, author:staff!calendar_events_author_fkey(full_name), people:calendar_event_people(staff(id, full_name)), alerts:calendar_event_alerts(days_before)"
    )
    .lt("starts_at", hotelWallTimeToISO(`${addDays(to, 1)}T00:00`))
    .gt("ends_at", hotelWallTimeToISO(`${from}T00:00`))
    .order("starts_at");
  if (error) throw new Error(`Could not load the events: ${error.message}`);
  return ((data ?? []) as unknown as EventRow[]).map(({ author, people, alerts, ...e }) => ({
    ...e,
    by_name: author?.full_name ?? null,
    people: people.flatMap((p) => (p.staff ? [p.staff] : [])).sort((a, b) => a.full_name.localeCompare(b.full_name, "fr")),
    alerts: alerts.map((a) => a.days_before).filter(isAlertDays).sort((a, b) => b - a),
  }));
}

/**
 * The signed-in person's agenda between two hotel days (both included): their work
 * time (set by their chef de service or HR), the reminders they are to receive (their
 * own or left by a colleague) and those they left for others. The database returns
 * nothing else.
 */
export async function loadAgenda(from: string, to: string): Promise<Agenda> {
  const me = await getOwnStaff();
  if (!me) return { staffId: null, reminders: [], events: [], work: {} };
  const supabase = createClient(await cookies());
  const workPromise = loadOwnWork(me.id, from, to);
  const eventsPromise = loadEvents(from, to);
  const { data, error } = await supabase
    .from("reminders")
    .select("id, staff_id, created_by_staff_id, title, note, remind_at, done_at, notified_at, recipient:staff!reminders_staff_id_fkey(full_name), author:staff!reminders_created_by_staff_id_fkey(full_name)")
    .gte("remind_at", hotelWallTimeToISO(`${from}T00:00`))
    .lt("remind_at", hotelWallTimeToISO(`${addDays(to, 1)}T00:00`))
    .order("remind_at");
  if (error) throw new Error(`Could not load the agenda: ${error.message}`);
  return {
    staffId: me.id,
    work: await workPromise,
    events: await eventsPromise,
    reminders: ((data ?? []) as unknown as Row[]).map(({ recipient, author, ...r }) => ({ ...r, for_name: recipient?.full_name ?? null, by_name: author?.full_name ?? null })),
  };
}
