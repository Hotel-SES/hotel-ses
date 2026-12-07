"use server";

import { db, failed, ok, record, refuse, revalidateApp } from "@/lib/server/actions-kit";
import { NOT_ALLOWED, getOwnStaff, getSession } from "@/lib/server/session";
import { can } from "@/lib/permissions";
import { createAdminClient } from "@/utils/supabase/admin";
import { notify } from "@/lib/server/notify";
import { ABSENCE_LABEL, formatDay, formatDayList, paintLabel, type Paint } from "@/lib/calendar";
import { isDate, type AbsenceKind, type Hours } from "@/lib/calendar";
import { parseTime } from "@/lib/hours";

/**
 * Working hours and absences. HR and the admin plan every service (planning.edit); a
 * chef de service (staff.is_supervisor) the people of their own service. The database
 * applies the same rule (hours_write, app_chef_of). Each person sees their own hours in
 * their calendar, where the notifications lead.
 *   the usual week    work_schedule: a start and an end per weekday, no row = day off
 *   a dated day       shift_entries: other hours or a day off that day, and the hours worked
 *   absences          leave, sickness or other, over a range of days
 *   painting          one value on many days of many people at once (paintDays, the
 *                     database function planning_paint), each person told once
 * Times are the hotel's wall-clock "HH:MM"; an end before the start ends the next day.
 */

const validHours = (hours: Hours | null | undefined): hours is Hours =>
  Boolean(hours) && parseTime(hours!.start) !== null && parseTime(hours!.end) !== null && hours!.start !== hours!.end;

/**
 * Null when the signed-in person may plan all these employees, else the refusal to
 * return. Their services are read with the secret key: the check must not depend on
 * which staff rows the caller may read.
 */
async function mayPlan(staffIds: number[]) {
  const session = await getSession();
  if (!session || session.mustChangePassword) return NOT_ALLOWED;
  if (can(session.rights, "planning.edit")) return null;
  const me = await getOwnStaff();
  if (!me?.isSupervisor) return NOT_ALLOWED;
  const ids = [...new Set(staffIds)];
  const { data, error } = await createAdminClient().from("staff").select("id, department").in("id", ids);
  if (error) return failed("check the service of planned people", error);
  if (data.length !== ids.length || data.some((s) => s.department !== me.department)) return refuse("Vous planifiez seulement les personnes de votre service.");
  return null;
}

const BAD_HOURS = "Horaires non valides : une heure de début et une heure de fin différentes, au format HH:MM.";
const ABSENCE_KINDS: readonly AbsenceKind[] = ["leave", "sick", "other"];

/** Sets an employee's usual hours on one or several weekdays (1 = lundi … 7 = dimanche); `null` makes them days off. */
export async function setUsualHours(staffId: number, weekdays: number[], hours: Hours | null) {
  const denied = await mayPlan([staffId]);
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

  await notify([staffId], { kind: "hours.changed", title: "Vos horaires habituels ont changé", link: "/calendar" });
  await record("staff.hours", staffId, { weekdays: days, ...(hours ? { start: hours.start, end: hours.end } : { day_off: true }) });
  revalidateApp();
  return ok();
}

/** Gives other employees the same usual week as `fromStaffId` (their own is replaced). */
export async function copyUsualWeek(fromStaffId: number, toStaffIds: number[]) {
  const targets = [...new Set(toStaffIds)].filter((id) => Number.isInteger(id) && id !== fromStaffId);
  if (targets.length === 0) return refuse("Choisissez au moins un employé.");
  const denied = await mayPlan([fromStaffId, ...targets]);
  if (denied) return denied;
  const supabase = await db();

  const { data: week, error: readError } = await supabase.from("work_schedule").select("weekday, start_time, end_time").eq("staff_id", fromStaffId);
  if (readError) return failed("read usual week", readError);
  const { error: clearError } = await supabase.from("work_schedule").delete().in("staff_id", targets);
  if (clearError) return failed("clear usual weeks", clearError);
  if (week.length) {
    const { error } = await supabase.from("work_schedule").insert(targets.flatMap((staff_id) => week.map((day) => ({ staff_id, ...day }))));
    if (error) return failed("copy usual week", error);
  }

  await notify(targets, { kind: "hours.changed", title: "Vos horaires habituels ont changé", link: "/calendar" });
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
  const denied = await mayPlan([staffId]);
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

  await notify([staffId], { kind: "hours.changed", title: "Votre journée a été modifiée", body: formatDay(date), link: `/calendar?view=week&date=${date}` });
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
  const denied = await mayPlan([staffId]);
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
    link: `/calendar?view=week&date=${input.from}`,
  });
  await record("staff.absence", staffId, { from: input.from, to: input.to, kind: input.kind });
  revalidateApp();
  return ok(data);
}

export async function removeAbsence(absenceId: number) {
  if ((await getSession()) === null) return NOT_ALLOWED;
  const supabase = await db();
  const { data: absence } = await supabase.from("absences").select("staff_id, starts_on, ends_on, kind").eq("id", absenceId).maybeSingle();
  if (!absence) return refuse("Absence introuvable.");
  const denied = await mayPlan([absence.staff_id]);
  if (denied) return denied;
  const { error } = await supabase.from("absences").delete().eq("id", absenceId);
  if (error) return failed("remove absence", error);

  await notify([absence.staff_id], { kind: "hours.changed", title: "Une absence a été supprimée", body: absence.starts_on === absence.ends_on ? formatDay(absence.starts_on) : `Du ${formatDay(absence.starts_on)} au ${formatDay(absence.ends_on)}`, link: `/calendar?view=week&date=${absence.starts_on}` });
  await record("staff.absence_remove", absence.staff_id, { from: absence.starts_on, to: absence.ends_on, kind: absence.kind });
  revalidateApp();
  return ok();
}

const MAX_PAINTED = 1000;

/**
 * Puts one value on many days at once (the planning's paint palette): hours, a day off,
 * back to the usual week, or an absence. One transaction (planning_paint), then one
 * notification per person listing their days, not one per day.
 */
export async function paintDays(cells: { staffId: number; date: string }[], paint: Paint) {
  const unique = [...new Map(cells.map((c) => [`${c.staffId}:${c.date}`, c])).values()];
  if (unique.length === 0) return refuse("Choisissez au moins un jour.");
  if (unique.length > MAX_PAINTED) return refuse(`Au plus ${MAX_PAINTED} jours à la fois.`);
  if (!unique.every((c) => Number.isInteger(c.staffId) && c.staffId > 0 && isDate(c.date))) return refuse("Date non valide.");
  if (paint.kind === "hours" && !validHours(paint.hours)) return refuse(BAD_HOURS);
  if (paint.kind === "absence" && !ABSENCE_KINDS.includes(paint.absence)) return refuse("Motif non valide.");
  if (!["hours", "off", "usual", "absence"].includes(paint.kind)) return refuse("Valeur non valide.");
  const denied = await mayPlan(unique.map((c) => c.staffId));
  if (denied) return denied;

  const supabase = await db();
  const { error } = await supabase.rpc("planning_paint", {
    p_staff: unique.map((c) => c.staffId),
    p_dates: unique.map((c) => c.date),
    p_kind: paint.kind,
    p_start: paint.kind === "hours" ? paint.hours.start : null,
    p_end: paint.kind === "hours" ? paint.hours.end : null,
    p_absence: paint.kind === "absence" ? paint.absence : null,
  });
  if (error) {
    if (error.code === "42501") return NOT_ALLOWED;
    return failed("paint the planning", error);
  }

  const byPerson = new Map<number, string[]>();
  for (const c of unique) byPerson.set(c.staffId, [...(byPerson.get(c.staffId) ?? []), c.date]);
  const label = paintLabel(paint);
  for (const [staffId, dates] of byPerson) {
    const first = [...dates].sort()[0];
    await notify([staffId], {
      kind: "hours.changed",
      title: dates.length === 1 ? "Votre journée a été modifiée" : `Votre planning a changé (${dates.length} jours)`,
      body: `${label} : ${formatDayList(dates)}`,
      link: `/calendar?view=week&date=${first}`,
    });
  }
  await record("staff.paint", null, { value: label, people: byPerson.size, days: unique.length, staff: [...byPerson.keys()] });
  revalidateApp();
  return ok({ days: unique.length, people: byPerson.size });
}
