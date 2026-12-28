export const HOTEL_TIME_ZONE = "Africa/Tunis";

export const DAY_MS = 864e5;
export const pad2 = (n: number) => String(n).padStart(2, "0");

const partsFormat = new Intl.DateTimeFormat("en-GB", {
  timeZone: HOTEL_TIME_ZONE,
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
});

export interface WallTime {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
}

export function hotelParts(instant: Date | number | string): WallTime {
  const p: Record<string, number> = {};
  for (const { type, value } of partsFormat.formatToParts(new Date(instant))) if (type !== "literal") p[type] = Number(value);
  return { year: p.year, month: p.month, day: p.day, hour: p.hour === 24 ? 0 : p.hour, minute: p.minute };
}

export const formatWallDate = (w: Pick<WallTime, "year" | "month" | "day">) => `${pad2(w.day)}/${pad2(w.month)}/${w.year}`;
export const formatWallTime = (w: Pick<WallTime, "hour" | "minute">) => `${pad2(w.hour)}:${pad2(w.minute)}`;

export const formatDate = (instant: Date | number | string) => formatWallDate(hotelParts(instant));
export const formatTime = (instant: Date | number | string) => formatWallTime(hotelParts(instant));
export const formatDateTime = (instant: Date | number | string) => {
  const w = hotelParts(instant);
  return `${formatWallDate(w)} ${formatWallTime(w)}`;
};

export function hotelDayNumber(instant: Date | number | string): number {
  const w = hotelParts(instant);
  return Date.UTC(w.year, w.month - 1, w.day) / DAY_MS;
}

export function toHotelDateTimeValue(instant: Date | number | string): string {
  const w = hotelParts(instant);
  return `${w.year}-${pad2(w.month)}-${pad2(w.day)}T${formatWallTime(w)}`;
}

export function parseWallTime(value: string): WallTime | null {
  const m = value.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/);
  return m ? { year: +m[1], month: +m[2], day: +m[3], hour: +m[4], minute: +m[5] } : null;
}

export function hotelWallTimeToISO(value: string): string {
  const w = parseWallTime(value);
  if (!w || /(?:Z|[+-]\d{2}:?\d{2})$/.test(value)) return new Date(value).toISOString();
  const asUtc = Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute);
  const offsetAt = (t: number) => {
    const p = hotelParts(t);
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - t;
  };
  let instant = asUtc - offsetAt(asUtc);
  instant = asUtc - offsetAt(instant);
  return new Date(instant).toISOString();
}

export function hotelOffsetMinutes(at: number): number {
  const p = hotelParts(at);
  const wall = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute);
  return Math.round((wall - Math.floor(at / 60_000) * 60_000) / 60_000);
}

export function formatUtcOffset(minutes: number): string {
  if (minutes === 0) return "UTC";
  const sign = minutes > 0 ? "+" : "-";
  const abs = Math.abs(minutes);
  return `UTC${sign}${Math.floor(abs / 60)}${abs % 60 ? `:${pad2(abs % 60)}` : ""}`;
}
