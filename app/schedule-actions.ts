"use server";

import { db, failed, ok, record, refuse, revalidateApp } from "@/lib/server/actions-kit";
import { deny } from "@/lib/server/session";
import { notify } from "@/lib/server/notify";
import { ABSENCE_LABEL, formatDay } from "@/lib/calendar";
import { isDate, type AbsenceKind, type Hours } from "@/lib/calendar";
import { parseTime } from "@/lib/hours";

/**
 * Working hours and absences (capability staff.manage: HR and the admin).
 *   the usual week    work_schedule: a start and an end per weekday, no row = day off
 *   a dated day       shift_entries: other hours or a day off that day, and the hours worked
 *   absences          leave, sickness or other, over a range of days
 * Times are the hotel's wall-clock "HH:MM"; an end before the start ends the next day.
 */

const validHours = (hours: Hours | null | undefined): hours is Hours =>
  Boolean(hours) && parseTime(hours!.start) !== null && parseTime(hours!.end) !== null && hours!.start !== hours!.end;

const BAD_HOURS = "Horaires non valides : une heure de début et une heure de fin différentes, au format HH:MM.";
const ABSENCE_KINDS: readonly AbsenceKind[] = ["leave", "sick", "other"];

/** Sets an employee's usual hours on one or several weekdays (1 = lundi … 7 = dimanche); `null` makes them days off. */
export async function setUsualHours(staffId: number, weekdays: number[], hours: Hours | null) {
  const denied = await deny("staff.manage");
  if (denied) return denied;
  const days = [...new Set(weekdays)].filter((d) => Number.isInteger(d) && d >= 1 && d <= 7);
  if (!Number.isInteger(staffId) || days.length === 0) return refuse("Jour non valide.");
  if (hours !== null && !validHours(hours)) return refuse(BAD_HOURS);
  const supabase = await db();

  const { error } = hours
    ? await supabase.from("work_schedule").upsert(
        days.map((weekday) => ({ staff_id: staffId, weekday, start_time: hours.start, end_time: hours.end, updated_at: new Date().toISOString() })),
        { onConflict: "staff_id,weekday" }
      )
    : await supabase.from("work_schedule").delete().eq("staff_id", staffId).in("weekday", days);
  if (error) return failed("save usual hours", error);

  await notify([staffId], { kind: "hours.changed", title: "Vos horaires habituels ont changé", link: "/planning" });
  await record("staff.hours", staffId, { weekdays: days, ...(hours ? { start: hours.start, end: hours.end } : { day_off: true }) });
  revalidateApp();
  return ok();
}

/** Gives other employees the same usual week as `fromStaffId` (their own is replaced). */
export async function copyUsualWeek(fromStaffId: number, toStaffIds: number[]) {
  const denied = await deny("staff.manage");
  if (denied) return denied;
  const targets = [...new Set(toStaffIds)].filter((id) => Number.isInteger(id) && id !== fromStaffId);
  if (targets.length === 0) return refuse("Choisissez au moins un employé.");
  const supabase = await db();

  const { data: week, error: readError } = await supabase.from("work_schedule").select("weekday, start_time, end_time").eq("staff_id", fromStaffId);
  if (readError) return failed("read usual week", readError);
  const { error: clearError } = await supabase.from("work_schedule").delete().in("staff_id", targets);
  if (clearError) return failed("clear usual weeks", clearError);
  if (week.length) {
    const { error } = await supabase.from("work_schedule").insert(targets.flatMap((staff_id) => week.map((day) => ({ staff_id, ...day }))));
    if (error) return failed("copy usual week", error);
  }

  await notify(targets, { kind: "hours.changed", title: "Vos horaires habituels ont changé", link: "/planning" });
  await record("staff.hours_copy", fromStaffId, { to: targets, working_days: week.length });
  revalidateApp();
  return ok({ week });
}

export interface DayInput {
  /** "usual": follow the usual week · "off": a day off that day · hours: other hours that day. */
  plan: "usual" | "off" | Hours;
  /** Hours really worked, or null when not entered. */
  actual: Hours | null;
  note: string;
}

/** Saves one employee's dated day. A day with nothing to say (usual plan, no worked hours, no note) is removed. */
export async function setDay(staffId: number, date: string, input: DayInput) {
  const denied = await deny("staff.manage");
  if (denied) return denied;
  if (!Number.isInteger(staffId) || !isDate(date)) return refuse("Date non valide.");
  const planned = typeof input.plan === "object" ? input.plan : null;
  if (planned && !validHours(planned)) return refuse(BAD_HOURS);
  if (input.actual && !validHours(input.actual)) return refuse(BAD_HOURS);
  const note = input.note.trim();
  const supabase = await db();

  const nothing = input.plan === "usual" && !input.actual && !note;
  const { error } = nothing
    ? await supabase.from("shift_entries").delete().eq("staff_id", staffId).eq("work_date", date)
    : await supabase.from("shift_entries").upsert(
        {
          staff_id: staffId,
          work_date: date,
          is_day_off: input.plan === "off",
          planned_start: planned?.start ?? null,
          planned_end: planned?.end ?? null,
          actual_start: input.actual?.start ?? null,
          actual_end: input.actual?.end ?? null,
          note: note || null,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "staff_id,work_date" }
      );
  if (error) return failed("save day", error);

  await notify([staffId], { kind: "hours.changed", title: "Votre journée a été modifiée", body: formatDay(date), link: `/planning?view=day&date=${date}` });
  await record("staff.day", staffId, {
    date,
    plan: planned ? `${planned.start}-${planned.end}` : input.plan,
    ...(input.actual ? { worked: `${input.actual.start}-${input.actual.end}` } : {}),
  });
  revalidateApp();
  return ok();
}

/** Declares an absence over a range of days (both included). */
export async function addAbsence(staffId: number, input: { from: string; to: string; kind: AbsenceKind; note?: string }) {
  const denied = await deny("staff.manage");
  if (denied) return denied;
  if (!Number.isInteger(staffId) || !isDate(input.from) || !isDate(input.to)) return refuse("Dates non valides.");
  if (input.to < input.from) return refuse("La fin de l’absence est avant son début.");
  if (!ABSENCE_KINDS.includes(input.kind)) return refuse("Motif non valide.");
  const supabase = await db();

  const { data, error } = await supabase
    .from("absences")
    .insert({ staff_id: staffId, starts_on: input.from, ends_on: input.to, kind: input.kind, note: input.note?.trim() || null })
    .select("id, staff_id, starts_on, ends_on, kind, note")
    .single();
  if (error) return failed("add absence", error);

  await notify([staffId], {
    kind: "hours.changed",
    title: `${ABSENCE_LABEL[input.kind]} enregistré${input.kind === "leave" ? "" : "e"}`,
    body: input.from === input.to ? formatDay(input.from) : `Du ${formatDay(input.from)} au ${formatDay(input.to)}`,
    link: `/planning?view=day&date=${input.from}`,
  });
  await record("staff.absence", staffId, { from: input.from, to: input.to, kind: input.kind });
  revalidateApp();
  return ok(data);
}

export async function removeAbsence(absenceId: number) {
  const denied = await deny("staff.manage");
  if (denied) return denied;
  const supabase = await db();
  const { data: absence } = await supabase.from("absences").select("staff_id, starts_on, ends_on, kind").eq("id", absenceId).maybeSingle();
  if (!absence) return refuse("Absence introuvable.");
  const { error } = await supabase.from("absences").delete().eq("id", absenceId);
  if (error) return failed("remove absence", error);

  await notify([absence.staff_id], { kind: "hours.changed", title: "Une absence a été supprimée", body: absence.starts_on === absence.ends_on ? formatDay(absence.starts_on) : `Du ${formatDay(absence.starts_on)} au ${formatDay(absence.ends_on)}`, link: `/planning?view=day&date=${absence.starts_on}` });
  await record("staff.absence_remove", absence.staff_id, { from: absence.starts_on, to: absence.ends_on, kind: absence.kind });
  revalidateApp();
  return ok();
}
