import { toHotelDateTimeValue } from "./datetime";

/**
 * Reminders of the personal agenda (/calendar): what a person asked to be reminded
 * of, and when. Plain module: the form, the server actions and the tests.
 */

export interface Reminder {
  id: number;
  /** The person it is for. */
  staff_id: number;
  /** Who wrote it (null: that person has left). */
  created_by_staff_id: number | null;
  /** Names, for « De la part de » / « Pour ». */
  for_name: string | null;
  by_name: string | null;
  title: string;
  note: string | null;
  /** The instant, ISO. */
  remind_at: string;
  done_at: string | null;
  notified_at: string | null;
  /** « Me le rappeler »: the event (and its occurrence, ISO) it is about. */
  event_id: number | null;
  occurrence_start: string | null;
}

export const REMINDER_TITLE_MAX = 200;
export const REMINDER_NOTE_MAX = 1000;

export interface ReminderInput {
  /** A colleague it is for; leave out for oneself. */
  forStaffId?: number | null;
  title: string;
  note?: string | null;
  /** Hotel wall-clock time, "YYYY-MM-DDTHH:mm". */
  at: string;
  /** « Me le rappeler »: the event it is about, and which occurrence (ISO). Only on a new reminder. */
  eventId?: number | null;
  occurrenceStart?: string | null;
}

/** Why a reminder cannot be saved, or null. */
export function reminderProblem(input: ReminderInput): string | null {
  const title = input.title.trim();
  if (!title) return "Écrivez de quoi vous souhaitez qu’on vous rappelle.";
  if (title.length > REMINDER_TITLE_MAX) return `Le titre fait au plus ${REMINDER_TITLE_MAX} caractères.`;
  if ((input.note ?? "").length > REMINDER_NOTE_MAX) return `La note fait au plus ${REMINDER_NOTE_MAX} caractères.`;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input.at)) return "Choisissez le jour et l’heure du calendrier éditorial.";
  if (input.eventId != null && !(Number.isInteger(input.eventId) && input.eventId > 0)) return "Événement inconnu.";
  if (input.occurrenceStart != null && Number.isNaN(Date.parse(input.occurrenceStart))) return "Occurrence inconnue.";
  return null;
}

/** The hotel day ("YYYY-MM-DD") a reminder falls on. */
export const reminderDay = (r: Pick<Reminder, "remind_at">) => toHotelDateTimeValue(r.remind_at).slice(0, 10);
