import { addDays, isDate } from "./calendar";
import { hotelWallTimeToISO, toHotelDateTimeValue } from "./datetime";
import { can } from "./permissions";
import type { Role } from "./roles";

/**
 * Shared events of the calendar (/calendar), on a layer: the whole hotel, or one
 * service. Plain module: the page, the form, the server actions and the tests. The
 * database applies the same rules (migration 20261204200000_calendar_events.sql).
 */

export const EVENT_LAYERS = ["hotel", "service"] as const;
export type EventLayer = (typeof EVENT_LAYERS)[number];

/** What the calendar shows: one's own hours and reminders, then the shared layers. */
export const CALENDAR_LAYERS = ["mine", ...EVENT_LAYERS] as const;
export type CalendarLayer = (typeof CALENDAR_LAYERS)[number];

export const CALENDAR_LAYER_LABEL: Record<CalendarLayer, string> = { mine: "Moi", service: "Services", hotel: "Hôtel" };

/** Days before the event an alert goes out (8:00 hotel time; the same day: 8:00, or an hour before an early event). */
export const ALERT_DAYS = [30, 7, 1, 0] as const;
export type AlertDays = (typeof ALERT_DAYS)[number];
export const ALERT_LABEL: Record<AlertDays, string> = { 30: "1 mois avant", 7: "1 semaine avant", 1: "La veille", 0: "Le jour même" };

export const EVENT_TITLE_MAX = 200;
export const EVENT_NOTE_MAX = 2000;
export const EVENT_PEOPLE_MAX = 200;

export interface CalendarEvent {
  id: number;
  layer: EventLayer;
  /** The service of a service event; null on the hotel layer. */
  department: string | null;
  title: string;
  note: string | null;
  /** Instants, ISO; `ends_at` is exclusive (an all-day event ends at midnight after its last day). */
  starts_at: string;
  ends_at: string;
  all_day: boolean;
  created_by_staff_id: number | null;
  by_name: string | null;
  people: { id: number; full_name: string }[];
  alerts: AlertDays[];
}

export interface EventInput {
  layer: EventLayer;
  department?: string | null;
  title: string;
  note?: string | null;
  allDay: boolean;
  /** Hotel wall-clock "YYYY-MM-DDTHH:mm"; an all-day event: "YYYY-MM-DD" (its first and last day). */
  start: string;
  end: string;
  people: number[];
  alerts: number[];
}

const WALL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
export const isAlertDays = (value: unknown): value is AlertDays => ALERT_DAYS.includes(value as AlertDays);
export const isEventLayer = (value: unknown): value is EventLayer => EVENT_LAYERS.includes(value as EventLayer);

/** Why an event cannot be saved, or null. */
export function eventProblem(input: EventInput): string | null {
  const title = input.title.trim();
  if (!title) return "Donnez un titre à l’événement.";
  if (title.length > EVENT_TITLE_MAX) return `Le titre fait au plus ${EVENT_TITLE_MAX} caractères.`;
  if ((input.note ?? "").length > EVENT_NOTE_MAX) return `La note fait au plus ${EVENT_NOTE_MAX} caractères.`;
  if (!isEventLayer(input.layer)) return "Choisissez où l’événement apparaît.";
  if (input.layer === "service" && !input.department) return "Choisissez le service.";
  if (input.allDay) {
    if (!isDate(input.start) || !isDate(input.end)) return "Choisissez le premier et le dernier jour.";
    if (input.end < input.start) return "Le dernier jour vient après le premier.";
  } else {
    if (!WALL.test(input.start) || !WALL.test(input.end)) return "Choisissez le début et la fin.";
    if (input.end <= input.start) return "La fin vient après le début.";
  }
  if (!input.alerts.every(isAlertDays)) return "Rappel inconnu.";
  if (!input.people.every((id) => Number.isInteger(id) && id > 0)) return "Personne inconnue.";
  if (new Set(input.people).size > EVENT_PEOPLE_MAX) return `Au plus ${EVENT_PEOPLE_MAX} personnes concernées.`;
  return null;
}

/** The instants stored: an all-day event runs from midnight of its first day to midnight after its last. */
export function eventInstants(input: Pick<EventInput, "allDay" | "start" | "end">): { starts_at: string; ends_at: string } {
  return input.allDay
    ? { starts_at: hotelWallTimeToISO(`${input.start}T00:00`), ends_at: hotelWallTimeToISO(`${addDays(input.end, 1)}T00:00`) }
    : { starts_at: hotelWallTimeToISO(input.start), ends_at: hotelWallTimeToISO(input.end) };
}

/** The form's values for a stored event: the reverse of eventInstants. */
export function eventFormValues(event: Pick<CalendarEvent, "starts_at" | "ends_at" | "all_day">): { start: string; end: string } {
  const start = toHotelDateTimeValue(event.starts_at);
  const end = toHotelDateTimeValue(event.ends_at);
  return event.all_day ? { start: start.slice(0, 10), end: addDays(end.slice(0, 10), -1) } : { start, end };
}

/** The hotel days ("YYYY-MM-DD") an event covers, first to last. */
export function eventDays(event: Pick<CalendarEvent, "starts_at" | "ends_at">): string[] {
  const first = toHotelDateTimeValue(event.starts_at).slice(0, 10);
  // the end is exclusive: an event ending at midnight does not cover the next day
  const last = toHotelDateTimeValue(new Date(new Date(event.ends_at).getTime() - 60_000)).slice(0, 10);
  const days: string[] = [];
  for (let day = first; day <= last && days.length < 366; day = addDays(day, 1)) days.push(day);
  return days.length ? days : [first];
}

/**
 * Where the signed-in person may write events: the hotel layer, every service, or
 * the service they are chef of. The database says the same (calendar_layer_writable).
 */
export interface EventRights {
  hotel: boolean;
  /** Services they may write events for: every one, or theirs as its chef. */
  services: "all" | string[];
}

export function eventRights(role: Role, me: { department: string; isSupervisor: boolean } | null): EventRights {
  return {
    hotel: can(role, "events.hotel"),
    services: can(role, "events.services") ? "all" : me?.isSupervisor ? [me.department] : [],
  };
}

export const canWriteEvents = (rights: EventRights) => rights.hotel || rights.services === "all" || rights.services.length > 0;

export function canWriteLayer(rights: EventRights, layer: EventLayer, department: string | null | undefined): boolean {
  if (layer === "hotel") return rights.hotel;
  return Boolean(department) && (rights.services === "all" || rights.services.includes(department as string));
}

/** The layers shown, from the URL ("mine,hotel"); all of them when absent or unreadable. */
export function parseLayers(value: unknown): CalendarLayer[] {
  if (typeof value !== "string" || !value) return [...CALENDAR_LAYERS];
  const chosen = CALENDAR_LAYERS.filter((layer) => value.split(",").includes(layer));
  return chosen.length ? chosen : [...CALENDAR_LAYERS];
}

/**
 * When an alert goes out: 8:00 hotel time, `days` before the event's first day; the
 * same day, an hour before an event that starts before 9:00. As the database
 * (calendar_alert_at), which sends it.
 */
export function alertAt(input: Pick<EventInput, "allDay" | "start">, days: AlertDays): number {
  const startsAt = new Date(eventInstants({ ...input, end: input.start }).starts_at).getTime();
  const morning = new Date(hotelWallTimeToISO(`${addDays(input.start.slice(0, 10), -days)}T08:00`)).getTime();
  return days === 0 && !input.allDay && startsAt - 3_600_000 < morning ? startsAt - 3_600_000 : morning;
}
