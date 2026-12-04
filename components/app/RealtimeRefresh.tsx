"use client";

import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";

// messages and read marks: the unread counts (menu, list, app icon) and read receipts stay current
// everywhere; the database sends each person only the rows of their own conversations.
// reminders: an open calendar shows one left for me (or by me, from another device) at once
// calendar_events: an event added for the hotel or my service shows at once (it must be in the
// realtime publication first, migration 20261204200000: one missing table refuses the whole channel)
const TABLES = ["rooms", "reclamations", "staff", "departments", "messages", "conversation_members", "reminders", "calendar_events"] as const;

/** One live-updates subscription for the whole app (mounted once by the app layout). */
export function RealtimeRefresh({ enabled }: { enabled: boolean }) {
  useRealtimeRefresh("realtime-app", TABLES, enabled);
  return null;
}
