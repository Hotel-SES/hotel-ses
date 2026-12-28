import "server-only";
import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { loadUnreadMessages } from "./messages";
import { getOwnStaffId } from "./session";

export interface LiveCounts {
  messages: number;
  calendar: number;
}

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
