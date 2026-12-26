import { parseTime, shiftMinutes } from "./hours";

/**
 * The staff calendar's arithmetic: what an employee is planned to do on a date (the
 * dated day, else the usual week), whether they are away, and who is on shift at a
 * given time. Dates are plain "YYYY-MM-DD" strings and times "HH:MM", in the hotel's
 * wall-clock time; nothing here reads the clock. Same rules as the database function
 * staff_on_shift (supabase/migrations/20261130200000_hours_calendar.sql).
 */

export interface Hours {
  start: string;
  end: string;
}

/** A row of work_schedule: the usual hours of a weekday (ISO: 1 = lundi). */
export interface UsualDay {
  staff_id: number;
  weekday: number;
  start_time: string;
  end_time: string;
}

/** A row of shift_entries: a dated day that differs from the usual week, and the hours really worked. */
export interface DayEntry {
  staff_id: number;
  work_date: string;
  is_day_off: boolean;
  planned_start: string | null;
  planned_end: string | null;
  actual_start: string | null;
  actual_end: string | null;
  note: string | null;
}

export type AbsenceKind = "leave" | "sick" | "other";

export interface Absence {
  id: number;
  staff_id: number;
  starts_on: string;
  ends_on: string;
  kind: AbsenceKind;
  note: string | null;
}

/** The calendar view last chosen, kept on this device for a year: /calendar opens on it. */
export const AGENDA_VIEW_COOKIE = "calendar_view";

export const ABSENCE_LABEL: Record<AbsenceKind, string> = { leave: "Congé", sick: "Maladie", other: "Absence" };

export const WEEKDAY_NAMES = ["Lundi", "Mardi", "Mercredi", "Jeudi", "Vendredi", "Samedi", "Dimanche"];
export const WEEKDAY_SHORT = ["Lun", "Mar", "Mer", "Jeu", "Ven", "Sam", "Dim"];
export const MONTH_NAMES = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];

/* ───────────── dates as strings ───────────── */

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const toUTC = (date: string) => new Date(`${date}T00:00:00Z`);
const fromUTC = (d: Date) => d.toISOString().slice(0, 10);

/** True for a real calendar date written "YYYY-MM-DD". */
export const isDate = (value: unknown): value is string => typeof value === "string" && DATE_PATTERN.test(value) && !Number.isNaN(toUTC(value).getTime()) && fromUTC(toUTC(value)) === value;

export function addDays(date: string, days: number): string {
  const d = toUTC(date);
  d.setUTCDate(d.getUTCDate() + days);
  return fromUTC(d);
}

/** ISO weekday: 1 = lundi … 7 = dimanche. */
export const weekdayOf = (date: string): number => toUTC(date).getUTCDay() || 7;

/** The Monday of the week a date is in. */
export const weekStart = (date: string): string => addDays(date, 1 - weekdayOf(date));

/** The seven dates of the week a date is in, Monday first. */
export const weekDates = (date: string): string[] => Array.from({ length: 7 }, (_, i) => addDays(weekStart(date), i));

/** The weeks (Monday first) that cover the month a date is in: whole weeks, so 28 to 42 dates. */
export function monthDates(date: string): string[] {
  const first = `${date.slice(0, 8)}01`;
  const d = toUTC(first);
  d.setUTCMonth(d.getUTCMonth() + 1, 0);
  const last = fromUTC(d);
  const dates: string[] = [];
  for (let day = weekStart(first); day <= addDays(weekStart(last), 6); day = addDays(day, 1)) dates.push(day);
  return dates;
}

/** The same day of the month before or after (clamped to that month's last day). */
export function addMonths(date: string, months: number): string {
  const d = toUTC(`${date.slice(0, 8)}01`);
  d.setUTCMonth(d.getUTCMonth() + months);
  const year = d.getUTCFullYear();
  const month = d.getUTCMonth();
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return fromUTC(new Date(Date.UTC(year, month, Math.min(Number(date.slice(8)), lastDay))));
}

/** "2026-11-30" -> "30/11/2026". */
export const formatDay = (date: string) => `${date.slice(8)}/${date.slice(5, 7)}/${date.slice(0, 4)}`;

/** "Ven 25 décembre". */
export const formatShortDay = (date: string) => `${WEEKDAY_SHORT[weekdayOf(date) - 1]} ${Number(date.slice(8))} ${MONTH_NAMES[Number(date.slice(5, 7)) - 1]}`;

/** "Vendredi 25 décembre". */
export const formatDayTitle = (date: string) => `${WEEKDAY_NAMES[weekdayOf(date) - 1]} ${Number(date.slice(8))} ${MONTH_NAMES[Number(date.slice(5, 7)) - 1]}`;

const SHORT_MONTHS = ["janv.", "févr.", "mars", "avr.", "mai", "juin", "juil.", "août", "sept.", "oct.", "nov.", "déc."];

/** "21 – 27 décembre", "28 décembre – 3 janvier": a span of days, as a page's title; `short`: "28 déc. – 3 janv.". */
export function formatSpan(from: string, to: string, short = false): string {
  const month = (date: string) => (short ? SHORT_MONTHS : MONTH_NAMES)[Number(date.slice(5, 7)) - 1];
  return from.slice(0, 7) === to.slice(0, 7) ? `${Number(from.slice(8))} – ${Number(to.slice(8))} ${month(to)}` : `${Number(from.slice(8))} ${month(from)} – ${Number(to.slice(8))} ${month(to)}`;
}

/** "vendredi 25 décembre 2026". */
export const formatLongDay = (date: string) => `${WEEKDAY_NAMES[weekdayOf(date) - 1].toLowerCase()} ${Number(date.slice(8))} ${MONTH_NAMES[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`;

/** "07:00:00" (database) or "07:00" -> "07:00". */
export const clock = (time: string) => time.slice(0, 5);

export const formatHours = (hours: Hours) => `${hours.start} – ${hours.end}`;

/** "lun 14/12, mar 15/12 et ven 18/12"; past five days, the first four and how many more. */
export function formatDayList(dates: readonly string[]): string {
  const days = [...new Set(dates)].sort().map((d) => `${WEEKDAY_SHORT[weekdayOf(d) - 1].toLowerCase()} ${d.slice(8)}/${d.slice(5, 7)}`);
  if (days.length > 5) return `${days.slice(0, 4).join(", ")} et ${days.length - 4} autres jours`;
  return days.length > 1 ? `${days.slice(0, -1).join(", ")} et ${days[days.length - 1]}` : (days[0] ?? "");
}

/* ───────────── painting the planning ───────────── */

/** The three usual shifts. */
export const SHIFT_PRESETS: readonly ({ label: string } & Hours)[] = [
  { label: "Matin", start: "07:00", end: "15:00" },
  { label: "Soir", start: "15:00", end: "23:00" },
  { label: "Nuit", start: "23:00", end: "07:00" },
];

export type ShiftPart = "morning" | "evening" | "night";

/** The part of the day a shift belongs to, by when it starts. */
export function shiftPart(hours: Hours): ShiftPart {
  const hour = Number(hours.start.slice(0, 2));
  return hour >= 4 && hour < 13 ? "morning" : hour >= 13 && hour < 21 ? "evening" : "night";
}

/** What a stroke puts on each day painted. */
export type Paint = { kind: "hours"; hours: Hours } | { kind: "off" } | { kind: "usual" } | { kind: "absence"; absence: AbsenceKind };

/** "Matin 07:00 – 15:00", "Repos", "Horaire habituel", "Congé". */
export function paintLabel(paint: Paint): string {
  if (paint.kind === "hours") {
    const preset = SHIFT_PRESETS.find((p) => p.start === paint.hours.start && p.end === paint.hours.end);
    return preset ? `${preset.label} ${formatHours(paint.hours)}` : formatHours(paint.hours);
  }
  if (paint.kind === "off") return "Repos";
  if (paint.kind === "usual") return "Horaire habituel";
  return ABSENCE_LABEL[paint.absence];
}

/* ───────────── what is planned ───────────── */

export interface CalendarData {
  usual: readonly UsualDay[];
  entries: readonly DayEntry[];
  absences: readonly Absence[];
}

export interface CalendarIndex {
  usual: Map<string, Hours>;
  entries: Map<string, DayEntry>;
  absences: Map<number, Absence[]>;
}

/** Lookup tables over a calendar's rows; build once, ask many times. */
export function indexCalendar(data: CalendarData): CalendarIndex {
  const absences = new Map<number, Absence[]>();
  for (const a of data.absences) absences.set(a.staff_id, [...(absences.get(a.staff_id) ?? []), a]);
  return {
    usual: new Map(data.usual.map((u) => [`${u.staff_id}:${u.weekday}`, { start: clock(u.start_time), end: clock(u.end_time) }])),
    entries: new Map(data.entries.map((e) => [`${e.staff_id}:${e.work_date}`, e])),
    absences,
  };
}

/** An employee's usual hours on a weekday, or null (day off). */
export const usualHours = (index: CalendarIndex, staffId: number, weekday: number): Hours | null => index.usual.get(`${staffId}:${weekday}`) ?? null;

export interface DayPlan {
  /** Hours planned for that date: the dated day when there is one, else the usual week. Null = day off. */
  planned: Hours | null;
  /** The date differs from the usual week (other hours, or a day off). */
  changed: boolean;
  /** Hours really worked, when entered. */
  actual: Hours | null;
  /** The absence that covers the date, if any. */
  absence: Absence | null;
  note: string | null;
}

/** What an employee's day looks like on a date. */
export function dayPlan(index: CalendarIndex, staffId: number, date: string): DayPlan {
  const entry = index.entries.get(`${staffId}:${date}`);
  const usual = usualHours(index, staffId, weekdayOf(date));
  const dated: Hours | null = entry?.planned_start && entry.planned_end ? { start: clock(entry.planned_start), end: clock(entry.planned_end) } : null;
  const planned = entry?.is_day_off ? null : dated ?? usual;
  return {
    planned,
    changed: Boolean(entry && (entry.is_day_off ? usual !== null : dated !== null)),
    actual: entry?.actual_start && entry.actual_end ? { start: clock(entry.actual_start), end: clock(entry.actual_end) } : null,
    absence: index.absences.get(staffId)?.find((a) => a.starts_on <= date && date <= a.ends_on) ?? null,
    note: entry?.note ?? null,
  };
}

/** « 07–15 », « 07:30–16 »: hours as short as they can be read. */
export function shortHours(hours: Hours): string {
  const cut = (t: string) => (t.endsWith(":00") ? t.slice(0, 2) : t);
  return `${cut(hours.start)}–${cut(hours.end)}`;
}

/** Minutes of a pair of hours (a night shift counts past midnight); 0 for none. */
export const minutesOf = (hours: Hours | null): number => (hours ? shiftMinutes(hours.start, hours.end) ?? 0 : 0);

export interface WeekTotals {
  /** Minutes planned over the dates, days of absence left out. */
  planned: number;
  /** Minutes worked, over the days where they were entered. */
  worked: number;
  /** Minutes planned on those same days: what `worked` compares to. */
  plannedWhereWorked: number;
  /** Days with worked hours entered. */
  daysEntered: number;
}

/** Planned and worked time of an employee over some dates. */
export function totals(index: CalendarIndex, staffId: number, dates: readonly string[]): WeekTotals {
  const sum: WeekTotals = { planned: 0, worked: 0, plannedWhereWorked: 0, daysEntered: 0 };
  for (const date of dates) {
    const day = dayPlan(index, staffId, date);
    const planned = day.absence ? 0 : minutesOf(day.planned);
    sum.planned += planned;
    if (day.actual) {
      sum.worked += minutesOf(day.actual);
      sum.plannedWhereWorked += planned;
      sum.daysEntered++;
    }
  }
  return sum;
}

/** Minutes of an employee's usual week. */
export const usualWeekMinutes = (index: CalendarIndex, staffId: number): number => [1, 2, 3, 4, 5, 6, 7].reduce((sum, weekday) => sum + minutesOf(usualHours(index, staffId, weekday)), 0);

/* ───────────── who is on shift ───────────── */

const covers = (hours: Hours, minute: number, startedYesterday: boolean): boolean => {
  const from = parseTime(hours.start);
  const to = parseTime(hours.end);
  if (from === null || to === null) return false;
  if (startedYesterday) return from > to && minute < to; // a night shift, not over yet
  return from < to ? minute >= from && minute < to : minute >= from;
};

/**
 * Is the employee on shift on `date` at `time`? Absent people are not; a night shift
 * that started the evening before counts until its end.
 */
export function onShift(index: CalendarIndex, staffId: number, date: string, time: string): boolean {
  const minute = parseTime(time);
  if (minute === null) return false;
  const today = dayPlan(index, staffId, date);
  if (today.absence) return false;
  if (today.planned && covers(today.planned, minute, false)) return true;
  const yesterday = dayPlan(index, staffId, addDays(date, -1));
  return Boolean(!yesterday.absence && yesterday.planned && covers(yesterday.planned, minute, true));
}
