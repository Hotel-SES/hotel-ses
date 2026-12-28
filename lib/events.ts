import { addDays, formatDay, isDate, weekdayOf, WEEKDAY_NAMES } from "./calendar";
import { hotelWallTimeToISO, toHotelDateTimeValue } from "./datetime";
import { can, type Rights } from "./permissions";

/**
 * Shared events of the calendar (/calendar), on a layer: the whole hotel, one service,
 * or marketing. An event may repeat, and carries its rappels. Plain module: the page,
 * the form, the server actions and the tests. The database applies the same rules
 * (migrations 20261204200000_calendar_events.sql, 20261207100000_calendar_v2.sql).
 */

export const EVENT_LAYERS = ["hotel", "service", "marketing"] as const;
export type EventLayer = (typeof EVENT_LAYERS)[number];

/** What the calendar shows: one's own hours and reminders, then the shared layers. */
export const CALENDAR_LAYERS = ["mine", ...EVENT_LAYERS] as const;
export type CalendarLayer = (typeof CALENDAR_LAYERS)[number];

export const CALENDAR_LAYER_LABEL: Record<CalendarLayer, string> = { mine: "Moi", service: "Services", hotel: "Hôtel", marketing: "Marketing" };

/** A marketing event's progress. */
export const EVENT_STATUSES = ["idea", "preparing", "ready", "published"] as const;
export type EventStatus = (typeof EVENT_STATUSES)[number];
export const EVENT_STATUS_LABEL: Record<EventStatus, string> = { idea: "Idée", preparing: "En préparation", ready: "Prêt", published: "Publié" };

export const EVENT_TITLE_MAX = 200;
export const EVENT_NOTE_MAX = 2000;
export const EVENT_PEOPLE_MAX = 200;
export const EVENT_DEPARTMENTS_MAX = 50;
export const EVENT_RAPPELS_MAX = 10;
/** A rappel goes out at most a year before (minutes). */
export const RAPPEL_MAX_MINUTES = 525_600;

/* ───────────── recurrence ───────────── */

export const RECURRENCE_FREQS = ["day", "week", "month", "year"] as const;
export type RecurrenceFreq = (typeof RECURRENCE_FREQS)[number];

/** As stored (calendar_events.recurrence); null: the event does not repeat. */
export interface Recurrence {
  freq: RecurrenceFreq;
  /** Every N days, weeks, months or years; 1 when absent. */
  interval?: number;
  /** Weekly only: ISO weekdays (1 = lundi … 7 = dimanche); the first day's when absent. */
  weekdays?: number[];
  /** Last day, inclusive ("YYYY-MM-DD"). */
  until?: string;
  /** How many times, counted from the first. */
  count?: number;
}

/** At most this many steps (days, weeks, months, years) are looked at, as in the database. */
const RECURRENCE_STEPS = 1000;

export function recurrenceProblem(r: Recurrence | null, firstDay: string): string | null {
  if (r === null) return null;
  if (!RECURRENCE_FREQS.includes(r.freq)) return "Répétition inconnue.";
  if (r.interval !== undefined && !(Number.isInteger(r.interval) && r.interval >= 1 && r.interval <= 99)) return "Répétez tous les 1 à 99.";
  if (r.weekdays !== undefined) {
    if (r.freq !== "week") return "Les jours ne servent qu’à une répétition par semaine.";
    if (!r.weekdays.length || !r.weekdays.every((d) => Number.isInteger(d) && d >= 1 && d <= 7) || new Set(r.weekdays).size !== r.weekdays.length) return "Choisissez au moins un jour.";
  }
  if (r.until !== undefined && r.count !== undefined) return "Jusqu’à une date ou un nombre de fois, pas les deux.";
  if (r.until !== undefined && (!isDate(r.until) || r.until < firstDay)) return "La fin de la répétition vient après le premier jour.";
  if (r.count !== undefined && !(Number.isInteger(r.count) && r.count >= 1 && r.count <= 999)) return "Répétez de 1 à 999 fois.";
  return null;
}

/** The recurrence stored: only the keys that say something. */
export function cleanRecurrence(r: Recurrence | null): Recurrence | null {
  if (!r) return null;
  const out: Recurrence = { freq: r.freq };
  if (r.interval && r.interval !== 1) out.interval = r.interval;
  if (r.freq === "week" && r.weekdays?.length) out.weekdays = [...r.weekdays].sort((a, b) => a - b);
  if (r.until) out.until = r.until;
  else if (r.count) out.count = r.count;
  return out;
}

const plural = (n: number, one: string, many: string) => (n === 1 ? one : `${n} ${many}`);

/** « Chaque lundi et jeudi, jusqu’au 30/06/2027 », « Tous les 2 mois, 6 fois ». */
export function recurrenceLabel(r: Recurrence, firstDay: string): string {
  const n = r.interval ?? 1;
  let every: string;
  if (r.freq === "day") every = n === 1 ? "Chaque jour" : `Tous les ${n} jours`;
  else if (r.freq === "week") {
    const days = (r.weekdays?.length ? [...r.weekdays].sort((a, b) => a - b) : [weekdayOf(firstDay)]).map((d) => WEEKDAY_NAMES[d - 1].toLowerCase());
    const list = days.length > 1 ? `${days.slice(0, -1).join(", ")} et ${days[days.length - 1]}` : days[0];
    every = n === 1 ? `Chaque ${list}` : `Toutes les ${n} semaines, le ${list}`;
  } else if (r.freq === "month") every = `${n === 1 ? "Chaque mois" : `Tous les ${n} mois`}, le ${Number(firstDay.slice(8))}`;
  else every = n === 1 ? "Chaque année" : `Tous les ${n} ans`;
  if (r.until) return `${every}, jusqu’au ${formatDay(r.until)}`;
  if (r.count) return `${every}, ${plural(r.count, "une fois", "fois")}`;
  return every;
}

/** The occurrence days, in order, of a recurrence from its first day (hotel dates). */
function* occurrenceDays(firstDay: string, r: Recurrence | null): Generator<string> {
  if (!r) {
    yield firstDay;
    return;
  }
  const step = r.interval ?? 1;
  if (r.freq === "day") {
    for (let k = 0; k < RECURRENCE_STEPS; k++) yield addDays(firstDay, k * step);
  } else if (r.freq === "week") {
    const weekdays = r.weekdays?.length ? [...r.weekdays].sort((a, b) => a - b) : [weekdayOf(firstDay)];
    const monday = addDays(firstDay, 1 - weekdayOf(firstDay));
    for (let k = 0; k < RECURRENCE_STEPS; k++) {
      for (const weekday of weekdays) {
        const day = addDays(monday, k * 7 * step + weekday - 1);
        if (day >= firstDay) yield day;
      }
    }
  } else {
    const months = step * (r.freq === "year" ? 12 : 1);
    const [year, month, dayOfMonth] = firstDay.split("-").map(Number);
    for (let k = 0; k < RECURRENCE_STEPS; k++) {
      const m = month - 1 + k * months;
      const y = year + Math.floor(m / 12);
      const day = `${String(y).padStart(4, "0")}-${String((m % 12) + 1).padStart(2, "0")}-${String(dayOfMonth).padStart(2, "0")}`;
      // months without that day (the 31st, 29 February) are skipped
      if (isDate(day)) yield day;
    }
  }
}

export interface Occurrence {
  /** Instants, ISO. */
  start: string;
  end: string;
}

/**
 * The occurrences of an event that overlap [from, to), minus its exceptions (the
 * occurrences deleted or changed on their own). As calendar_occurrences() in the
 * database: in hotel wall time, at the first occurrence's time of day; `until` is
 * inclusive; `count` counts from the first, exceptions included.
 */
export function expandOccurrences(
  event: { starts_at: string; ends_at: string; recurrence: Recurrence | null },
  exceptions: readonly string[],
  from: string,
  to: string,
): Occurrence[] {
  const wall = toHotelDateTimeValue(event.starts_at);
  const firstDay = wall.slice(0, 10);
  const time = wall.slice(11, 16);
  const length = new Date(event.ends_at).getTime() - new Date(event.starts_at).getTime();
  const fromMs = new Date(from).getTime();
  const toMs = new Date(to).getTime();
  const skipped = new Set(exceptions.map((e) => new Date(e).getTime()));
  const r = event.recurrence;
  const out: Occurrence[] = [];
  let n = 0;
  for (const day of occurrenceDays(firstDay, r)) {
    n += 1;
    if (r?.until && day > r.until) break;
    if (r?.count && n > r.count) break;
    const start = r ? new Date(hotelWallTimeToISO(`${day}T${time}`)).getTime() : new Date(event.starts_at).getTime();
    if (start >= toMs) break;
    if (start + length > fromMs && !skipped.has(start)) out.push({ start: new Date(start).toISOString(), end: new Date(start + length).toISOString() });
  }
  return out;
}

/* ───────────── rappels ───────────── */

export const RAPPEL_UNITS = [
  { id: "minutes", label: "minutes", minutes: 1 },
  { id: "hours", label: "heures", minutes: 60 },
  { id: "days", label: "jours", minutes: 1440 },
  { id: "weeks", label: "semaines", minutes: 10080 },
] as const;
export type RappelUnit = (typeof RAPPEL_UNITS)[number]["id"];

/** An all-day event's rappels count in days and weeks (they go out at 8:00). */
export const rappelUnits = (allDay: boolean) => (allDay ? RAPPEL_UNITS.filter((u) => u.minutes >= 1440) : RAPPEL_UNITS);

/** Minutes as the largest whole unit: 2880 → 2 jours. */
export function splitMinutes(minutes: number): { amount: number; unit: RappelUnit } {
  const unit = [...RAPPEL_UNITS].reverse().find((u) => minutes > 0 && minutes % u.minutes === 0) ?? RAPPEL_UNITS[0];
  return { amount: minutes / unit.minutes, unit: unit.id };
}

/** « 3 jours avant », « 2 h avant », « Au début »; all-day: « La veille (8:00) », « Le jour même (8:00) ». */
export function rappelLabel(minutes: number, allDay: boolean): string {
  if (allDay) {
    const days = Math.ceil(minutes / 1440);
    if (days === 0) return "Le jour même, à 8:00";
    if (days === 1) return "La veille, à 8:00";
    if (days % 7 === 0) return `${plural(days / 7, "1 semaine", "semaines")} avant, à 8:00`;
    return `${days} jours avant, à 8:00`;
  }
  if (minutes === 0) return "Au début";
  const { amount, unit } = splitMinutes(minutes);
  const word = { minutes: "min", hours: "h", days: amount === 1 ? "jour" : "jours", weeks: amount === 1 ? "semaine" : "semaines" }[unit];
  return `${amount} ${word} avant`;
}

/**
 * When a rappel goes out for an occurrence (ms): `minutes` before its start; an all-day
 * event: 8:00 hotel time, that many days before (rounded up). As calendar_rappel_at().
 */
export function rappelAt(occurrenceStart: string, allDay: boolean, minutes: number): number {
  if (!allDay) return new Date(occurrenceStart).getTime() - minutes * 60_000;
  const day = toHotelDateTimeValue(occurrenceStart).slice(0, 10);
  return new Date(hotelWallTimeToISO(`${addDays(day, -Math.ceil(minutes / 1440))}T08:00`)).getTime();
}

/* ───────────── events ───────────── */

/** One occurrence of an event, as the calendar shows it. */
export interface CalendarEvent {
  id: number;
  /** "meeting": a planned meeting of a conversation (conversation_id), written from Messages only. */
  layer: EventLayer | "meeting";
  /** A planned meeting's conversation: its members are its guests. */
  conversation_id: number | null;
  /** The service of a service event; null otherwise. */
  department: string | null;
  title: string;
  note: string | null;
  /** This occurrence's instants, ISO; `ends_at` is exclusive (an all-day event ends at midnight after its last day). */
  starts_at: string;
  ends_at: string;
  /** The event's own (first occurrence's) instants: what « toute la série » changes. */
  event_starts_at: string;
  event_ends_at: string;
  all_day: boolean;
  recurrence: Recurrence | null;
  /** A changed occurrence of a series: the series, and which occurrence it replaces. */
  series_id: number | null;
  original_start: string | null;
  status: EventStatus | null;
  channel: string | null;
  created_by_staff_id: number | null;
  by_name: string | null;
  /** `username`: for their avatar. */
  people: { id: number; full_name: string; username?: string | null }[];
  /** Services concerned: everyone in them sees the event, read only, and gets its rappels. */
  departments: string[];
  /** Minutes before each occurrence. */
  rappels: number[];
}

/** An occurrence's key: the event and its start (one event, many occurrences). */
export const occurrenceKey = (event: Pick<CalendarEvent, "id" | "starts_at">) => `${event.id}@${event.starts_at}`;

export interface EventInput {
  layer: EventLayer;
  department?: string | null;
  title: string;
  note?: string | null;
  allDay: boolean;
  /** Hotel wall-clock "YYYY-MM-DDTHH:mm"; an all-day event: "YYYY-MM-DD" (its first and last day). */
  start: string;
  end: string;
  recurrence: Recurrence | null;
  people: number[];
  /** Codes of the services concerned. */
  departments: string[];
  rappels: number[];
  status?: EventStatus | null;
  channel?: string | null;
}

/** On a recurring event: change or delete this occurrence only, or the whole series. */
export type EventScope = "one" | "series";

const WALL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
export const isEventLayer = (value: unknown): value is EventLayer => EVENT_LAYERS.includes(value as EventLayer);
export const isEventStatus = (value: unknown): value is EventStatus => EVENT_STATUSES.includes(value as EventStatus);

/** Why an event cannot be saved, or null. */
export function eventProblem(input: EventInput): string | null {
  const title = input.title.trim();
  if (!title) return "Donnez un titre à l’événement.";
  if (title.length > EVENT_TITLE_MAX) return `Le titre fait au plus ${EVENT_TITLE_MAX} caractères.`;
  if ((input.note ?? "").length > EVENT_NOTE_MAX) return `La note fait au plus ${EVENT_NOTE_MAX} caractères.`;
  if (!isEventLayer(input.layer)) return "Choisissez où l’événement apparaît.";
  if (input.layer === "service" && !input.department) return "Choisissez le service.";
  if (input.layer !== "marketing" && (input.status || input.channel)) return "Statut et canal : événements marketing seulement.";
  if (input.status && !isEventStatus(input.status)) return "Statut inconnu.";
  if (input.allDay) {
    if (!isDate(input.start) || !isDate(input.end)) return "Choisissez le premier et le dernier jour.";
    if (input.end < input.start) return "Le dernier jour vient après le premier.";
  } else {
    if (!WALL.test(input.start) || !WALL.test(input.end)) return "Choisissez le début et la fin.";
    if (input.end <= input.start) return "La fin vient après le début.";
  }
  const repeat = recurrenceProblem(input.recurrence, input.start.slice(0, 10));
  if (repeat) return repeat;
  if (input.rappels.length > EVENT_RAPPELS_MAX) return `Au plus ${EVENT_RAPPELS_MAX} rappels.`;
  if (!input.rappels.every((m) => Number.isInteger(m) && m >= 0 && m <= RAPPEL_MAX_MINUTES)) return "Un rappel va de 0 à 1 an avant.";
  if (!input.people.every((id) => Number.isInteger(id) && id > 0)) return "Personne inconnue.";
  if (new Set(input.people).size > EVENT_PEOPLE_MAX) return `Au plus ${EVENT_PEOPLE_MAX} personnes concernées.`;
  if (!input.departments.every((code) => typeof code === "string" && /^[A-Z0-9_]{1,64}$/.test(code))) return "Service inconnu.";
  if (new Set(input.departments).size > EVENT_DEPARTMENTS_MAX) return `Au plus ${EVENT_DEPARTMENTS_MAX} services concernés.`;
  return null;
}

/** The instants stored: an all-day event runs from midnight of its first day to midnight after its last. */
export function eventInstants(input: Pick<EventInput, "allDay" | "start" | "end">): { starts_at: string; ends_at: string } {
  return input.allDay
    ? { starts_at: hotelWallTimeToISO(`${input.start}T00:00`), ends_at: hotelWallTimeToISO(`${addDays(input.end, 1)}T00:00`) }
    : { starts_at: hotelWallTimeToISO(input.start), ends_at: hotelWallTimeToISO(input.end) };
}

/** The form's values for stored instants: the reverse of eventInstants. */
export function eventFormValues(event: { starts_at: string; ends_at: string; all_day: boolean }): { start: string; end: string } {
  const start = toHotelDateTimeValue(event.starts_at);
  const end = toHotelDateTimeValue(event.ends_at);
  return event.all_day ? { start: start.slice(0, 10), end: addDays(end.slice(0, 10), -1) } : { start, end };
}

/** The hotel days ("YYYY-MM-DD") an occurrence covers, first to last. */
export function eventDays(event: Pick<CalendarEvent, "starts_at" | "ends_at">): string[] {
  const first = toHotelDateTimeValue(event.starts_at).slice(0, 10);
  // the end is exclusive: an event ending at midnight does not cover the next day
  const last = toHotelDateTimeValue(new Date(new Date(event.ends_at).getTime() - 60_000)).slice(0, 10);
  const days: string[] = [];
  for (let day = first; day <= last && days.length < 366; day = addDays(day, 1)) days.push(day);
  return days.length ? days : [first];
}

/* ───────────── rights ───────────── */

/**
 * What the signed-in person may do with events. Direction (admin, it, gm, marketing:
 * events.manage) creates and changes every event; a chef de service creates events on
 * their own service and changes only those they created. The database says the same
 * (calendar_layer_writable, calendar_can_edit).
 */
export interface EventRights {
  manage: boolean;
  /** The service they are chef of, or null. */
  chefOf: string | null;
  staffId: number | null;
  /** Their own service. */
  department: string | null;
  /** May see the marketing layer. */
  marketing: boolean;
}

export function eventRights(rights: Rights, me: { id: number; department: string; isSupervisor: boolean } | null): EventRights {
  return {
    manage: can(rights, "events.manage"),
    chefOf: me?.isSupervisor ? me.department : null,
    staffId: me?.id ?? null,
    department: me?.department || null,
    marketing: can(rights, "marketing.view"),
  };
}

/** Listed among its people, or one's service among its services. */
export const concernsMe = (rights: Pick<EventRights, "staffId" | "department">, event: Pick<CalendarEvent, "people" | "departments"> & { conversation_id?: number | null }) =>
  // a planned meeting is seen only by the members of its conversation, its guests
  (event.conversation_id ?? null) !== null ||
  event.people.some((p) => p.id === rights.staffId) || (rights.department !== null && event.departments.includes(rights.department));

/**
 * Whether the calendar shows an event with these layers switched on: its own layer, or
 * « Moi » when it concerns the viewer (an event they see only because they are concerned,
 * a marketing one for reception say, has no layer of theirs to show under).
 */
export const eventShown = (event: Pick<CalendarEvent, "layer" | "people" | "departments"> & { conversation_id?: number | null }, layers: readonly CalendarLayer[], rights: Pick<EventRights, "staffId" | "department">) =>
  (event.layer !== "meeting" && layers.includes(event.layer)) || (layers.includes("mine") && concernsMe(rights, event));

export const canCreateEvents = (rights: EventRights) => rights.manage || rights.chefOf !== null;

export function canCreateOn(rights: EventRights, layer: EventLayer, department: string | null | undefined): boolean {
  if (rights.manage) return true;
  return layer === "service" && Boolean(department) && department === rights.chefOf;
}

/** The layers they may create on, in the form's order. */
export const creatableLayers = (rights: EventRights): EventLayer[] => (rights.manage ? [...EVENT_LAYERS] : rights.chefOf ? ["service"] : []);

export function canEdit(rights: EventRights, event: Pick<CalendarEvent, "layer" | "department" | "created_by_staff_id">): boolean {
  if (event.layer === "meeting") return false;
  if (rights.manage) return true;
  return (
    event.layer === "service" &&
    event.department !== null &&
    event.department === rights.chefOf &&
    rights.staffId !== null &&
    event.created_by_staff_id === rights.staffId
  );
}

/** The layers a person can switch on: marketing only for those who may see it. */
export const visibleLayers = (rights: Pick<EventRights, "marketing">): CalendarLayer[] =>
  CALENDAR_LAYERS.filter((layer) => layer !== "marketing" || rights.marketing);

/** The layers shown, from the URL ("mine,hotel"); every visible one when absent or unreadable. */
export function parseLayers(value: unknown, visible: readonly CalendarLayer[] = CALENDAR_LAYERS): CalendarLayer[] {
  if (typeof value !== "string" || !value) return [...visible];
  const chosen = visible.filter((layer) => value.split(",").includes(layer));
  return chosen.length ? chosen : [...visible];
}

/* ───────────── planned meetings ───────────── */

/** A planned meeting opens this long before each occurrence (meeting_start_planned). */
export const MEETING_OPENS_MS = 10 * 60_000;

/** Whether an occurrence's meeting can be joined now: from 10 minutes before to its end. */
export const meetingOpen = (o: { starts_at: string; ends_at: string }, now = Date.now()) => now >= Date.parse(o.starts_at) - MEETING_OPENS_MS && now < Date.parse(o.ends_at);

/** "jeu. 12/12 · 14:00–14:30": when an occurrence of a planned meeting takes place. */
export function plannedWhen(o: { starts_at: string; ends_at: string }): string {
  const start = toHotelDateTimeValue(o.starts_at);
  const end = toHotelDateTimeValue(o.ends_at);
  const day = start.slice(0, 10);
  const date = `${WEEKDAY_NAMES[weekdayOf(day) - 1].slice(0, 3).toLowerCase()}. ${day.slice(8)}/${day.slice(5, 7)}`;
  return `${date} · ${start.slice(11)}–${end.slice(0, 10) === day ? end.slice(11) : `${end.slice(8, 10)}/${end.slice(5, 7)} ${end.slice(11)}`}`;
}

export interface PlanInput {
  title: string;
  note: string;
  /** Hotel wall-clock "YYYY-MM-DDTHH:mm". */
  start: string;
  end: string;
  recurrence: Recurrence | null;
  rappels: number[];
}

/** Why a planned meeting cannot be saved, or null: an event's rules, timed, with no guests of its own. */
export const planProblem = (input: PlanInput): string | null =>
  eventProblem({ ...input, layer: "hotel", allDay: false, people: [], departments: [] })?.replace("l’événement", "la réunion") ?? null;
