"use server";

import { db, failed, ok, refuse } from "@/lib/server/actions-kit";
import { getOwnStaffId, getSession, NOT_ALLOWED } from "@/lib/server/session";

/**
 * A person's own notifications and devices. No capability is needed: every signed-in
 * account has them, and the database lets each account touch only its own rows.
 */

async function signedIn() {
  const session = await getSession();
  return session && !session.mustChangePassword ? session : null;
}

/** Marks notifications read: the ones given, or all of the person's unread ones. */
export async function markNotificationsRead(ids?: number[]) {
  if (!(await signedIn())) return NOT_ALLOWED;
  const supabase = await db();
  let query = supabase.from("notifications").update({ read_at: new Date().toISOString() }).is("read_at", null);
  if (ids) query = query.in("id", ids.filter((id) => Number.isInteger(id)));
  const { error } = await query;
  if (error) return failed("mark notifications read", error);
  return ok();
}

/** Registers this device for phone alerts (the browser's push subscription). */
export async function savePushSubscription(subscription: { endpoint?: string; keys?: { p256dh?: string; auth?: string } }, userAgent?: string) {
  if (!(await signedIn())) return NOT_ALLOWED;
  const staffId = await getOwnStaffId();
  if (!staffId) return refuse("Votre compte n’a pas de fiche d’employé.");
  const { endpoint, keys } = subscription;
  if (!endpoint || !/^https:\/\//.test(endpoint) || !keys?.p256dh || !keys.auth) return refuse("Abonnement non valide.");
  const supabase = await db();
  // the same device may have been registered under another account: it follows whoever is signed in
  const { error: clearError } = await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
  if (clearError) return failed("replace push subscription", clearError);
  const { error } = await supabase.from("push_subscriptions").insert({ staff_id: staffId, endpoint, p256dh: keys.p256dh, auth: keys.auth, user_agent: userAgent?.slice(0, 300) ?? null });
  if (error) return failed("save push subscription", error);
  return ok();
}

/** Stops phone alerts on this device. */
export async function removePushSubscription(endpoint: string) {
  if (!(await signedIn())) return NOT_ALLOWED;
  const supabase = await db();
  const { error } = await supabase.from("push_subscriptions").delete().eq("endpoint", endpoint);
  if (error) return failed("remove push subscription", error);
  return ok();
}
