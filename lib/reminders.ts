import { toHotelDateTimeValue } from "./datetime";

export interface Reminder {
  id: number;
  staff_id: number;
  created_by_staff_id: number | null;
  for_name: string | null;
  by_name: string | null;
  title: string;
  note: string | null;
  remind_at: string;
  done_at: string | null;
  notified_at: string | null;
  event_id: number | null;
  occurrence_start: string | null;
}

export const REMINDER_TITLE_MAX = 200;
export const REMINDER_NOTE_MAX = 1000;

export interface ReminderInput {
  forStaffId?: number | null;
  title: string;
  note?: string | null;
  at: string;
  eventId?: number | null;
  occurrenceStart?: string | null;
}

export function reminderProblem(input: ReminderInput): string | null {
  const title = input.title.trim();
  if (!title) return "Écrivez de quoi vous souhaitez qu’on vous rappelle.";
  if (title.length > REMINDER_TITLE_MAX) return `Le titre fait au plus ${REMINDER_TITLE_MAX} caractères.`;
  if ((input.note ?? "").length > REMINDER_NOTE_MAX) return `La note fait au plus ${REMINDER_NOTE_MAX} caractères.`;
  if (!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(input.at)) return "Choisissez le jour et l’heure du rappel.";
  if (input.eventId != null && !(Number.isInteger(input.eventId) && input.eventId > 0)) return "Événement inconnu.";
  if (input.occurrenceStart != null && Number.isNaN(Date.parse(input.occurrenceStart))) return "Occurrence inconnue.";
  return null;
}

export const reminderDay = (r: Pick<Reminder, "remind_at">) => toHotelDateTimeValue(r.remind_at).slice(0, 10);
