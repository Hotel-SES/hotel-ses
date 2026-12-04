"use client";

import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";

// messages and read marks: the unread counts (menu, list, app icon) and read receipts stay current
// everywhere; the database sends each person only the rows of their own conversations.
// reminders: an open calendar shows one left for me (or by me, from another device) at once
const TABLES = ["rooms", "reclamations", "staff", "departments", "messages", "conversation_members", "reminders"] as const;

/** One live-updates subscription for the whole app (mounted once by the app layout). */
export function RealtimeRefresh({ enabled }: { enabled: boolean }) {
  useRealtimeRefresh("realtime-app", TABLES, enabled);
  return null;
}
