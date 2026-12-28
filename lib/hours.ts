const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DAY_MINUTES = 24 * 60;

export function parseTime(value: string): number | null {
  const match = TIME_PATTERN.exec(value.trim());
  return match ? Number(match[1]) * 60 + Number(match[2]) : null;
}

export function shiftMinutes(start: string, end: string): number | null {
  const from = parseTime(start);
  const to = parseTime(end);
  if (from === null || to === null) return null;
  return to >= from ? to - from : to + DAY_MINUTES - from;
}

export function formatDuration(minutes: number): string {
  const total = Math.abs(Math.round(minutes));
  const rest = total % 60;
  return `${Math.floor(total / 60)} h${rest ? ` ${String(rest).padStart(2, "0")}` : ""}`;
}

export function formatDifference(workedMinutes: number, plannedMinutes: number): string {
  const difference = Math.round(workedMinutes - plannedMinutes);
  if (difference === 0) return "0 h";
  return `${difference > 0 ? "+" : "−"}${formatDuration(difference)}`;
}
