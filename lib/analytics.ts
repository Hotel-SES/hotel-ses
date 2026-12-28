import { addDays, isDate, weekdayOf } from "./calendar";
import { toHotelDateTimeValue } from "./datetime";

/**
 * Analytics over a period (/analytics): which days, what happened in them, and how
 * that compares with the period just before. Days are hotel days (Africa/Tunis).
 * Plain module: the page, the server and the tests.
 */

export type PeriodId = "7" | "30" | "month" | "custom";

export const PERIOD_OPTIONS: { value: PeriodId; label: string }[] = [
  { value: "7", label: "7 jours" },
  { value: "30", label: "30 jours" },
  { value: "month", label: "Ce mois" },
  { value: "custom", label: "Dates" },
];

/** Custom ranges are capped: a chart of every day stays readable. */
export const MAX_PERIOD_DAYS = 366;

export interface Period {
  id: PeriodId;
  /** First and last hotel day, both included ("YYYY-MM-DD"). */
  from: string;
  to: string;
  /** The same number of days just before. */
  prevFrom: string;
  prevTo: string;
  days: string[];
}

/** The hotel day of an instant. */
export const hotelDay = (instant: string | number | Date) => toHotelDateTimeValue(instant).slice(0, 10);

const daysBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 864e5) + 1;

/** The period asked for in the address, read safely; anything odd falls back to 30 days. */
export function resolvePeriod(params: { period?: string | null; from?: string | null; to?: string | null }, today: string): Period {
  let id: PeriodId = params.period === "7" || params.period === "30" || params.period === "month" || params.period === "custom" ? params.period : "30";
  let from: string;
  let to = today;
  if (id === "7") from = addDays(today, -6);
  else if (id === "month") from = `${today.slice(0, 8)}01`;
  else if (id === "custom" && isDate(params.from) && isDate(params.to) && params.from <= params.to) {
    from = params.from;
    to = params.to;
    if (daysBetween(from, to) > MAX_PERIOD_DAYS) from = addDays(to, -(MAX_PERIOD_DAYS - 1));
  } else {
    id = id === "custom" ? "30" : id;
    from = addDays(today, -29);
  }
  const length = daysBetween(from, to);
  return {
    id,
    from,
    to,
    prevFrom: addDays(from, -length),
    prevTo: addDays(from, -1),
    days: Array.from({ length }, (_, i) => addDays(from, i)),
  };
}

const within = (day: string, from: string, to: string) => day >= from && day <= to;

/** What the request numbers need from a request. */
export interface RequestFacts {
  created_at?: string | null;
  resolved_at?: string | null;
  department: string;
  room_id: number | null;
}

export interface RequestSummary {
  received: number;
  resolved: number;
  /** Mean minutes from creation to resolution, for those resolved in the period; null when none. */
  avgResolutionMinutes: number | null;
}

/** Requests received and resolved between two days, and how long resolving took. */
export function summarize(tickets: readonly RequestFacts[], from: string, to: string): RequestSummary {
  let received = 0;
  let resolved = 0;
  let minutes = 0;
  for (const t of tickets) {
    if (t.created_at && within(hotelDay(t.created_at), from, to)) received++;
    if (t.resolved_at && within(hotelDay(t.resolved_at), from, to)) {
      resolved++;
      if (t.created_at) minutes += Math.max(0, (Date.parse(t.resolved_at) - Date.parse(t.created_at)) / 60000);
    }
  }
  return { received, resolved, avgResolutionMinutes: resolved ? minutes / resolved : null };
}

/** Change from the previous value, in percent (rounded); null when there was nothing to compare with. */
export function change(current: number | null, previous: number | null): number | null {
  if (current === null || previous === null || previous === 0) return null;
  return Math.round(((current - previous) / previous) * 100);
}

/** Requests received on each day of the period. */
export function receivedByDay(tickets: readonly RequestFacts[], days: readonly string[]): number[] {
  const index = new Map(days.map((d, i) => [d, i]));
  const counts = days.map(() => 0);
  for (const t of tickets) {
    if (!t.created_at) continue;
    const i = index.get(hotelDay(t.created_at));
    if (i !== undefined) counts[i]++;
  }
  return counts;
}

/** Requests received at each hour of the day (0–23, hotel time), over the period. */
export function receivedByHour(tickets: readonly RequestFacts[], from: string, to: string): number[] {
  const counts = Array.from({ length: 24 }, () => 0);
  for (const t of tickets) {
    if (!t.created_at) continue;
    const local = toHotelDateTimeValue(t.created_at);
    if (within(local.slice(0, 10), from, to)) counts[Number(local.slice(11, 13))]++;
  }
  return counts;
}

/**
 * Requests received by weekday (rows, Monday first) and hour (columns, 0–23, hotel
 * time) over the period; `department`: one service only. The busiest moments of the
 * week, to staff them.
 */
export function receivedByWeekdayHour(tickets: readonly RequestFacts[], from: string, to: string, department?: string): number[][] {
  const grid = Array.from({ length: 7 }, () => Array.from({ length: 24 }, () => 0));
  for (const t of tickets) {
    if (!t.created_at || (department && t.department !== department)) continue;
    const local = toHotelDateTimeValue(t.created_at);
    const day = local.slice(0, 10);
    if (within(day, from, to)) grid[weekdayOf(day) - 1][Number(local.slice(11, 13))]++;
  }
  return grid;
}

/**
 * Splits counts into `levels` steps of colour (0: none). Steps follow the largest
 * count, so one busy hour does not wash the rest out to one shade: a count gets the
 * step of its share of the largest, rounded up.
 */
export function heatLevel(count: number, largest: number, levels = 4): number {
  if (count <= 0 || largest <= 0) return 0;
  return Math.min(levels, Math.ceil((count / largest) * levels));
}

export interface DepartmentRow {
  department: string;
  received: number;
  previous: number;
  resolved: number;
  avgResolutionMinutes: number | null;
}

/** Per department: received now and before, resolved, time to resolve; busiest first. */
export function byDepartment(tickets: readonly RequestFacts[], period: Pick<Period, "from" | "to" | "prevFrom" | "prevTo">): DepartmentRow[] {
  const groups = new Map<string, RequestFacts[]>();
  for (const t of tickets) groups.set(t.department, [...(groups.get(t.department) ?? []), t]);
  return [...groups]
    .map(([department, list]) => {
      const now = summarize(list, period.from, period.to);
      return { department, received: now.received, previous: summarize(list, period.prevFrom, period.prevTo).received, resolved: now.resolved, avgResolutionMinutes: now.avgResolutionMinutes };
    })
    .filter((r) => r.received || r.previous || r.resolved)
    .sort((a, b) => b.received - a.received || b.resolved - a.resolved);
}

/** What occupancy needs from a guest stay. */
export interface StayFacts {
  room_id: number;
  check_in_date: string;
  check_out_date?: string | null;
}

/**
 * Share of rooms occupied on each day (0–1): a room counts on a day when a stay
 * covers that night (arrived that day or before, leaves after it, or has not left).
 */
export function occupancyByDay(stays: readonly StayFacts[], totalRooms: number, days: readonly string[]): number[] {
  if (totalRooms <= 0) return days.map(() => 0);
  const spans = stays.map((s) => ({ room: s.room_id, in: hotelDay(s.check_in_date), out: s.check_out_date ? hotelDay(s.check_out_date) : null }));
  return days.map((day) => {
    const rooms = new Set<number>();
    for (const s of spans) if (s.in <= day && (s.out === null || s.out > day)) rooms.add(s.room);
    return Math.min(1, rooms.size / totalRooms);
  });
}

/** "1 h 05", "45 min", "2 j 3 h". */
export function formatDuration(minutes: number | null): string {
  if (minutes === null) return "–";
  const m = Math.round(minutes);
  if (m < 60) return `${m} min`;
  if (m < 24 * 60) return `${Math.floor(m / 60)} h ${String(m % 60).padStart(2, "0")}`;
  return `${Math.floor(m / 1440)} j ${Math.floor((m % 1440) / 60)} h`;
}
