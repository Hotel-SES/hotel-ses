import "server-only";
import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { loadUnreadMessages } from "./messages";
import { getOwnStaffId } from "./session";

/** The top bar's live counts (components/app/LiveBadges.tsx). */
export interface LiveCounts {
  /** Unread messages, muted conversations left out. */
  messages: number;
  /** Reminders a colleague left in my calendar that I have not seen there yet. */
  calendar: number;
}

/** New reminders in my calendar (reminders.seen_at, migration 20261204160000_live_badges.sql). A failure counts none and is logged. */
export async function loadNewInCalendar(): Promise<number> {
  const staffId = await getOwnStaffId();
  if (!staffId) return 0;
  const { count, error } = await createClient(await cookies()).from("reminders").select("id", { count: "exact", head: true }).eq("staff_id", staffId).is("seen_at", null);
  if (error) {
    console.error("Failed to count new reminders:", error);
    return 0;
  }
  return count ?? 0;
}

export async function loadLiveCounts(): Promise<LiveCounts> {
  const [messages, calendar] = await Promise.all([loadUnreadMessages(), loadNewInCalendar()]);
  return { messages, calendar };
}
