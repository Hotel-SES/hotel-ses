/**
 * Working-hours arithmetic on wall-clock times ("HH:MM"), for exact shifts
 * (start and end per day instead of morning / evening / night).
 * Plain module, no dates: a shift that ends at or before its start ends the next day.
 */

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DAY_MINUTES = 24 * 60;

/** "07:30" -> 450 minutes after midnight; null when the text is not a time. */
export function parseTime(value: string): number | null {
  const match = TIME_PATTERN.exec(value.trim());
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

/**
 * Length of a shift in minutes. "23:00" to "07:00" is 8 hours (it ends the next
 * day); the same start and end is an empty shift, not 24 hours. Null when either
 * time is not valid.
 */
export function shiftMinutes(start: string, end: string): number | null {
  const from = parseTime(start);
  const to = parseTime(end);
  if (from === null || to === null) return null;
  return to >= from ? to - from : to + DAY_MINUTES - from;
}

/** 510 -> "8 h 30", 480 -> "8 h", 45 -> "0 h 45". */
export function formatDuration(minutes: number): string {
  const total = Math.abs(Math.round(minutes));
  const rest = total % 60;
  return `${Math.floor(total / 60)} h${rest ? ` ${String(rest).padStart(2, "0")}` : ""}`;
}

/** Worked minus planned, signed: "+0 h 30" (extra time), "−1 h" (less), "0 h" (as planned). */
export function formatDifference(workedMinutes: number, plannedMinutes: number): string {
  const difference = Math.round(workedMinutes - plannedMinutes);
  if (difference === 0) return "0 h";
  return `${difference > 0 ? "+" : "−"}${formatDuration(difference)}`;
}
