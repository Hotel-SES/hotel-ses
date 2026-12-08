"use client";

import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";

// messages and read marks: the unread counts (menu, list, app icon) and read receipts stay current
// everywhere; the database sends each person only the rows of their own conversations.
// reminders: an open calendar shows one left for me (or by me, from another device) at once
// calendar_events: an event added for the hotel or my service shows at once (it must be in the
// realtime publication first, migration 20261204200000: one missing table refuses the whole channel)
// calendar_event_exceptions: an occurrence of a series deleted on its own (migration 20261207100000)
// message_reactions: a reaction shows at once in the open conversation (migration 20261208100000)
// work_schedule, shift_entries, absences: the Emploi du temps and the hours in the calendar show a
// colleague's change at once (published since migration 20261130200000)
const TABLES = ["rooms", "reclamations", "staff", "departments", "messages", "message_reactions", "conversation_members", "reminders", "calendar_events", "calendar_event_exceptions", "work_schedule", "shift_entries", "absences"] as const;

/** One live-updates subscription for the whole app (mounted once by the app layout). */
export function RealtimeRefresh({ enabled }: { enabled: boolean }) {
  useRealtimeRefresh("realtime-app", TABLES, enabled);
  return null;
}
