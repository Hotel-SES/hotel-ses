"use server";

import { db, failed, ok } from "@/lib/server/actions-kit";
import { loadLiveCounts } from "@/lib/server/badges";
import { deny, getSession } from "@/lib/server/session";

/**
 * The top bar's counts, read again when a realtime event says they changed: one small
 * read instead of re-rendering the whole page (components/app/LiveBadges.tsx).
 */
export async function liveCounts() {
  if (!(await getSession())) return { success: false as const, error: "Session expirée." };
  return ok(await loadLiveCounts());
}

/** Opening the calendar: the reminders left for me there are no longer new. */
export async function markCalendarSeen() {
  const denied = await deny("calendar.view");
  if (denied) return denied;
  const { error } = await (await db()).rpc("mark_calendar_seen");
  if (error) return failed("mark the calendar seen", error);
  return ok();
}
