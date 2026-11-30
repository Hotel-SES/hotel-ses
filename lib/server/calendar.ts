import "server-only";
import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { can } from "@/lib/permissions";
import type { Absence, DayEntry, UsualDay } from "@/lib/calendar";
import { addDays } from "@/lib/calendar";
import { getOwnStaff, type Session } from "./session";

export interface CalendarPerson {
  id: number;
  full_name: string;
  role: string;
  department: string;
  username: string | null;
}

/** Whose calendar an account sees: the whole hotel, one service, or only its own. */
export type CalendarScope = "hotel" | "service" | "own";

/** Every employee's usual week, for the HR hours screen (the database returns only what the role may read). */
export async function loadUsualWeek(): Promise<UsualDay[]> {
  const supabase = createClient(await cookies());
  const { data, error } = await supabase.from("work_schedule").select("staff_id, weekday, start_time, end_time");
  if (error) throw new Error(`Could not load working hours: ${error.message}`);
  return (data ?? []) as UsualDay[];
}

/**
 * The calendar between two dates (both included), for the signed-in account:
 * HR, management and the admin see the hotel, a team lead their service, anyone else
 * themselves. The database applies the same rule to the hours and absences; the list
 * of people is cut here to match, so nobody is shown as "nothing planned" by mistake.
 */
export async function loadCalendar(session: Session, from: string, to: string) {
  const supabase = createClient(await cookies());
  const me = await getOwnStaff();
  const scope: CalendarScope = can(session.role, "calendar.hotel") ? "hotel" : me?.isSupervisor ? "service" : "own";

  let people = supabase.from("staff").select("id, full_name, role, department, username").order("full_name");
  if (scope === "service") people = people.eq("department", me!.department);
  if (scope === "own") people = people.eq("id", me?.id ?? -1);

  const [staff, usual, entries, absences] = await Promise.all([
    people,
    supabase.from("work_schedule").select("staff_id, weekday, start_time, end_time"),
    // the day before too: a night shift that started then runs into the first date
    supabase.from("shift_entries").select("staff_id, work_date, is_day_off, planned_start, planned_end, actual_start, actual_end, note").gte("work_date", addDays(from, -1)).lte("work_date", to),
    supabase.from("absences").select("id, staff_id, starts_on, ends_on, kind, note").lte("starts_on", to).gte("ends_on", addDays(from, -1)),
  ]);
  const failed = staff.error ?? usual.error ?? entries.error ?? absences.error;
  if (failed) throw new Error(`Could not load the calendar: ${failed.message}`);

  const shown = new Set((staff.data ?? []).map((p) => p.id));
  return {
    scope,
    ownStaffId: me?.id ?? null,
    people: (staff.data ?? []) as CalendarPerson[],
    usual: ((usual.data ?? []) as UsualDay[]).filter((u) => shown.has(u.staff_id)),
    entries: ((entries.data ?? []) as DayEntry[]).filter((e) => shown.has(e.staff_id)),
    absences: ((absences.data ?? []) as Absence[]).filter((a) => shown.has(a.staff_id)),
  };
}
