"use server";

import { db, failed, ok, record, refuse, revalidateApp } from "@/lib/server/actions-kit";
import { stale, stillAs } from "@/lib/server/clash";
import { NOT_ALLOWED, getOwnStaff, getSession } from "@/lib/server/session";
import { can } from "@/lib/permissions";
import { createAdminClient } from "@/utils/supabase/admin";
import { notify } from "@/lib/server/notify";
import { ABSENCE_LABEL, formatDay, formatDayList, paintLabel, type Paint } from "@/lib/calendar";
import { isDate, type AbsenceKind, type DayEntry, type Hours, type UsualDay } from "@/lib/calendar";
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
 *
 * HR and a chef can plan the same people, and one person can plan from two devices: a
 * save that changes or removes planned hours states what the screen showed of them
 * (`seen`) and is applied only where that still holds, in the same statement or the same
 * database function (lib/server/clash.ts). Several days or people at once: those still
 * as seen change, the others are left as they are and counted; refused (`stale`) only
 * when none could change. Adding an absence adds a row and changes nothing: not checked.
 */

const SAVED_NOTHING = "Rien n’a été enregistré : voici la version à jour.";
const DAY_CHANGED = `Cette journée a été modifiée entre-temps. ${SAVED_NOTHING}`;

/** "HH:MM", or "HH:MM:SS" as the database gives it. */
const isTime = (value: unknown): value is string => typeof value === "string" && /^\d{2}:\d{2}(:\d{2})?$/.test(value);
const isTimeOrNull = (value: unknown): value is string | null => value === null || isTime(value);
const isSeenHours = (value: unknown): value is Hours | null => value === null || (typeof value === "object" && isTime((value as Hours).start) && isTime((value as Hours).end));

/** The note under a save that left some days alone, as with rooms (lib/rooms skippedRoomsNote). */
function skippedDaysNote(n: number): string {
  if (!n) return "";
  return n > 1 ? `${n} jours modifiés entre-temps sont restés tels quels.` : "1 jour modifié entre-temps est resté tel quel.";
}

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

/** One weekday of a usual week as the screen showed it: its hours, or null (a day off). */
export interface UsualSeen {
  weekday: number;
  hours: Hours | null;
}

/**
 * Sets an employee's usual hours on one or several weekdays (1 = lundi … 7 = dimanche); `null`
 * makes them days off. `seen`: each of those weekdays as shown. A weekday changed since is
 * left as it is and counted in `skipped`; `weekdays` lists those saved.
 */
export async function setUsualHours(staffId: number, weekdays: number[], hours: Hours | null, seen: UsualSeen[]) {
  const denied = await mayPlan([staffId]);
  if (denied) return denied;
  const days = [...new Set(weekdays)].filter((d) => Number.isInteger(d) && d >= 1 && d <= 7);
  if (!Number.isInteger(staffId) || days.length === 0) return refuse("Jour non valide.");
  if (hours !== null && !validHours(hours)) return refuse(BAD_HOURS);
  const shown = new Map((Array.isArray(seen) ? seen : []).filter((s) => isSeenHours(s?.hours)).map((s) => [s.weekday, s.hours]));
  if (!days.every((d) => shown.has(d))) return refuse("Horaires affichés manquants : rechargez la page.");
  const supabase = await db();
  const updated_at = new Date().toISOString();

  // one statement per weekday (seven at most), each applied only if that day is still as shown
  const saved: number[] = [];
  for (const weekday of days) {
    const was = shown.get(weekday) ?? null;
    const row = supabase.from("work_schedule");
    if (!hours && !was) {
      // a day off stays one; hours given to it since are not taken away
      const { data, error } = await row.select("weekday").eq("staff_id", staffId).eq("weekday", weekday);
      if (error) return failed("check usual hours", error);
      if (!data.length) saved.push(weekday);
      continue;
    }
    const { data, error } = !was
      ? // a day off that gets hours: inserted only if it is still a day off (no row)
        await row.upsert({ staff_id: staffId, weekday, start_time: hours!.start, end_time: hours!.end, updated_at }, { onConflict: "staff_id,weekday", ignoreDuplicates: true }).select("weekday")
      : hours
        ? await row.update({ start_time: hours.start, end_time: hours.end, updated_at }).eq("staff_id", staffId).eq("weekday", weekday).eq("start_time", was.start).eq("end_time", was.end).select("weekday")
        : await row.delete().eq("staff_id", staffId).eq("weekday", weekday).eq("start_time", was.start).eq("end_time", was.end).select("weekday");
    if (error) return failed("save usual hours", error);
    if (data.length) saved.push(weekday);
  }
  const skipped = days.length - saved.length;
  if (!saved.length) return stale(`${days.length > 1 ? "Ces horaires ont été modifiés" : "Cet horaire a été modifié"} entre-temps. ${SAVED_NOTHING}`);

  await notify([staffId], { kind: "hours.changed", title: "Vos horaires habituels ont changé", link: "/calendar" });
  await record("staff.hours", staffId, { weekdays: saved, ...(hours ? { start: hours.start, end: hours.end } : { day_off: true }) });
  revalidateApp();
  return ok({ weekdays: saved, skipped, note: skippedDaysNote(skipped) });
}

const isUsualRow = (row: unknown): row is UsualDay =>
  typeof row === "object" && row !== null && Number.isInteger((row as UsualDay).staff_id) && Number.isInteger((row as UsualDay).weekday) && isTime((row as UsualDay).start_time) && isTime((row as UsualDay).end_time);

/**
 * Gives other employees the same usual week as `fromStaffId` (their own is replaced).
 * `seen`: the usual weeks shown (work_schedule rows), of `fromStaffId` and of every target.
 * The week copied must still be the one shown, else nothing is copied; a target whose week
 * changed since keeps it and is counted in `skipped`. One transaction (planning_copy_week).
 */
export async function copyUsualWeek(fromStaffId: number, toStaffIds: number[], seen: UsualDay[]) {
  const targets = [...new Set(toStaffIds)].filter((id) => Number.isInteger(id) && id !== fromStaffId);
  if (targets.length === 0) return refuse("Choisissez au moins un employé.");
  if (!Array.isArray(seen) || !seen.every(isUsualRow)) return refuse("Horaires affichés manquants : rechargez la page.");
  const denied = await mayPlan([fromStaffId, ...targets]);
  if (denied) return denied;
  const supabase = await db();

  const people = new Set([fromStaffId, ...targets]);
  const { data, error } = await supabase.rpc("planning_copy_week", {
    p_from: fromStaffId,
    p_targets: targets,
    p_seen: seen.filter((s) => people.has(s.staff_id)).map((s) => ({ staff_id: s.staff_id, weekday: s.weekday, start: s.start_time, end: s.end_time })),
  });
  if (error) {
    if (error.code === "42501") return NOT_ALLOWED;
    return failed("copy usual week", error);
  }
  const left = new Set(((data ?? []) as { skipped_staff: number }[]).map((r) => r.skipped_staff));
  if (left.has(fromStaffId)) return stale("La semaine copiée a été modifiée entre-temps. Rien n’a été copié : voici la version à jour.");
  const copied = targets.filter((id) => !left.has(id));
  if (!copied.length) return stale(`${targets.length > 1 ? "Les semaines de ces employés ont été modifiées" : "La semaine de cet employé a été modifiée"} entre-temps. ${SAVED_NOTHING}`);
  const skipped = targets.length - copied.length;

  await notify(copied, { kind: "hours.changed", title: "Vos horaires habituels ont changé", link: "/calendar" });
  await record("staff.hours_copy", fromStaffId, { to: copied, working_days: seen.filter((s) => s.staff_id === fromStaffId).length });
  revalidateApp();
  return ok({
    copied,
    skipped,
    note: !skipped ? "" : skipped > 1 ? `Les semaines de ${skipped} employés, modifiées entre-temps, sont restées telles quelles.` : "La semaine d’un employé, modifiée entre-temps, est restée telle quelle.",
  });
}

export interface DayInput {
  /** "usual": follow the usual week · "off": a day off that day · hours: other hours that day. */
  plan: "usual" | "off" | Hours;
  /** Hours really worked, or null when not entered. */
  actual: Hours | null;
  note: string;
}

/** A dated day (its shift_entries row) as the day editor showed it; null when the day had none. */
export type DaySeen = Pick<DayEntry, "is_day_off" | "planned_start" | "planned_end" | "actual_start" | "actual_end" | "note">;

const isDaySeen = (value: unknown): value is DaySeen | null => {
  if (value === null) return true;
  if (typeof value !== "object") return false;
  const v = value as DaySeen;
  return typeof v.is_day_off === "boolean" && [v.planned_start, v.planned_end, v.actual_start, v.actual_end].every(isTimeOrNull) && (v.note === null || typeof v.note === "string");
};

/**
 * Saves one employee's dated day. A day with nothing to say (usual plan, no worked hours,
 * no note) is removed. `seen`: the day's row when the editor opened (null: none). The save
 * rewrites the whole row, so it applies only if the row is still exactly that: otherwise a
 * colleague's hours worked or note would go.
 */
export async function setDay(staffId: number, date: string, input: DayInput, seen: DaySeen | null) {
  const denied = await mayPlan([staffId]);
  if (denied) return denied;
  if (!Number.isInteger(staffId) || !isDate(date)) return refuse("Date non valide.");
  if (!isDaySeen(seen)) return refuse("Journée affichée manquante : rechargez la page.");
  const planned = typeof input.plan === "object" ? input.plan : null;
  if (planned && !validHours(planned)) return refuse(BAD_HOURS);
  if (input.actual && !validHours(input.actual)) return refuse(BAD_HOURS);
  const note = input.note.trim();
  const supabase = await db();

  const nothing = input.plan === "usual" && !input.actual && !note;
  const row = {
    is_day_off: input.plan === "off",
    planned_start: planned?.start ?? null,
    planned_end: planned?.end ?? null,
    actual_start: input.actual?.start ?? null,
    actual_end: input.actual?.end ?? null,
    note: note || null,
    updated_at: new Date().toISOString(),
  };
  const day = supabase.from("shift_entries");
  if (seen) {
    // the row as shown, in the same UPDATE / DELETE
    const { data, error } = await stillAs((nothing ? day.delete() : day.update(row)).eq("staff_id", staffId).eq("work_date", date), seen).select("id");
    if (error) return failed("save day", error);
    if (!data.length) return stale(DAY_CHANGED);
  } else if (nothing) {
    // nothing shown, nothing saved: only a row added since says otherwise (left as it is)
    const { data, error } = await day.select("id").eq("staff_id", staffId).eq("work_date", date);
    if (error) return failed("check day", error);
    if (data.length) return stale(DAY_CHANGED);
  } else {
    // no row shown: an INSERT, refused by the unique (staff_id, work_date) if one came since
    const { error } = await day.insert({ staff_id: staffId, work_date: date, ...row });
    if (error?.code === "23505") return stale(DAY_CHANGED);
    if (error) return failed("save day", error);
  }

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

const ABSENCE_CHANGED = `Cette absence a été modifiée ou supprimée entre-temps. ${SAVED_NOTHING}`;

/**
 * Removes the absence shown. Its id is what was seen: an absence is never updated in place
 * (painting over some of its days deletes it and adds the days kept as new absences), so a
 * row with that id is still exactly the absence on screen, and the DELETE by id is the check.
 */
export async function removeAbsence(absenceId: number) {
  if ((await getSession()) === null) return NOT_ALLOWED;
  const supabase = await db();
  const { data: absence } = await supabase.from("absences").select("staff_id, starts_on, ends_on, kind").eq("id", absenceId).maybeSingle();
  if (!absence) return stale(ABSENCE_CHANGED);
  const denied = await mayPlan([absence.staff_id]);
  if (denied) return denied;
  const { data: gone, error } = await supabase.from("absences").delete().eq("id", absenceId).select("id");
  if (error) return failed("remove absence", error);
  if (!gone.length) return stale(ABSENCE_CHANGED);

  await notify([absence.staff_id], { kind: "hours.changed", title: "Une absence a été supprimée", body: absence.starts_on === absence.ends_on ? formatDay(absence.starts_on) : `Du ${formatDay(absence.starts_on)} au ${formatDay(absence.ends_on)}`, link: `/calendar?view=week&date=${absence.starts_on}` });
  await record("staff.absence_remove", absence.staff_id, { from: absence.starts_on, to: absence.ends_on, kind: absence.kind });
  revalidateApp();
  return ok();
}

const MAX_PAINTED = 1000;

/**
 * What a planning cell showed of what painting changes: the day's own plan (a day off, other
 * hours, or neither: the usual week) and the absences over it. Hours worked, the note and the
 * usual week are not painted over, so they are not part of it.
 */
export interface CellSeen {
  off: boolean;
  start: string | null;
  end: string | null;
  /** Ids of the absences over that day, [] when none. */
  absences: number[];
}

export interface PaintCell {
  staffId: number;
  date: string;
  seen: CellSeen;
}

const isCellSeen = (value: unknown): value is CellSeen => {
  if (typeof value !== "object" || value === null) return false;
  const v = value as CellSeen;
  return typeof v.off === "boolean" && isTimeOrNull(v.start) && isTimeOrNull(v.end) && Array.isArray(v.absences) && v.absences.every((id) => Number.isInteger(id) && id > 0);
};

/**
 * Puts one value on many days at once (the planning's paint palette): hours, a day off,
 * back to the usual week, or an absence. One transaction (planning_paint): each cell takes
 * the value only if it still shows what `seen` says; the others are left as they are and
 * counted in `skipped`. Then one notification per person listing their days, not one per day.
 */
export async function paintDays(cells: PaintCell[], paint: Paint) {
  const unique = [...new Map(cells.map((c) => [`${c.staffId}:${c.date}`, c])).values()];
  if (unique.length === 0) return refuse("Choisissez au moins un jour.");
  if (unique.length > MAX_PAINTED) return refuse(`Au plus ${MAX_PAINTED} jours à la fois.`);
  if (!unique.every((c) => Number.isInteger(c.staffId) && c.staffId > 0 && isDate(c.date))) return refuse("Date non valide.");
  if (!unique.every((c) => isCellSeen(c.seen))) return refuse("Jours affichés manquants : rechargez la page.");
  if (paint.kind === "hours" && !validHours(paint.hours)) return refuse(BAD_HOURS);
  if (paint.kind === "absence" && !ABSENCE_KINDS.includes(paint.absence)) return refuse("Motif non valide.");
  if (!["hours", "off", "usual", "absence"].includes(paint.kind)) return refuse("Valeur non valide.");
  const denied = await mayPlan(unique.map((c) => c.staffId));
  if (denied) return denied;

  const supabase = await db();
  const { data, error } = await supabase.rpc("planning_paint", {
    p_staff: unique.map((c) => c.staffId),
    p_dates: unique.map((c) => c.date),
    p_kind: paint.kind,
    p_start: paint.kind === "hours" ? paint.hours.start : null,
    p_end: paint.kind === "hours" ? paint.hours.end : null,
    p_absence: paint.kind === "absence" ? paint.absence : null,
    p_seen: unique.map((c) => ({ off: c.seen.off, start: c.seen.start, end: c.seen.end, absences: c.seen.absences })),
  });
  if (error) {
    if (error.code === "42501") return NOT_ALLOWED;
    return failed("paint the planning", error);
  }
  // the cells left alone: changed since the screen showed them
  const left = new Set(((data ?? []) as { skipped_staff: number; skipped_date: string }[]).map((r) => `${r.skipped_staff}:${r.skipped_date}`));
  const painted = unique.filter((c) => !left.has(`${c.staffId}:${c.date}`));
  const skipped = unique.length - painted.length;
  if (!painted.length) return stale(`${unique.length > 1 ? "Ces jours ont été modifiés" : "Ce jour a été modifié"} entre-temps. ${SAVED_NOTHING}`);

  const byPerson = new Map<number, string[]>();
  for (const c of painted) byPerson.set(c.staffId, [...(byPerson.get(c.staffId) ?? []), c.date]);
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
  await record("staff.paint", null, { value: label, people: byPerson.size, days: painted.length, staff: [...byPerson.keys()], ...(skipped ? { skipped } : {}) });
  revalidateApp();
  return ok({ days: painted.length, people: byPerson.size, skipped, note: skippedDaysNote(skipped) });
}
