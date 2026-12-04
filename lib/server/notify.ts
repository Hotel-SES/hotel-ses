import "server-only";
import { sendNotification, setVapidDetails } from "web-push";
import { createAdminClient } from "@/utils/supabase/admin";
import { requestLabel, requestLinkForAssignee, type NotificationKind } from "@/lib/notifications";
import { problemCatalog } from "@/lib/problems";
import { orEmpty, readProblems } from "./lists";
import { getOwnStaffId } from "./session";

/**
 * Tells people something happened that concerns them: a line in their notifications
 * (shown by the bell, delivered live) and an alert on the devices where they asked
 * for one. Called by server actions once the action has succeeded; it uses the secret
 * key, since nobody can write a notification from the browser.
 *
 * It never fails the action that called it: a notification that could not be sent is
 * logged, and the change itself stands.
 */

export interface Notice {
  kind: NotificationKind;
  title: string;
  body?: string;
  /** Page to open, inside the app ("/requests/291"). */
  link?: string;
}

const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
const privateKey = process.env.VAPID_PRIVATE_KEY;
/**
 * Who runs this server, for the push services: an https: address or a mailto:. By
 * default the site's own address, which Vercel provides (without "https://");
 * VAPID_SUBJECT replaces it, and is needed where Vercel's variable is not there
 * (another host, or a machine running the app locally).
 */
const subject = process.env.VAPID_SUBJECT || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : undefined);
/** Phone alerts are sent only where the key pair is configured (see README, Notifications). */
const pushReady = Boolean(publicKey && privateKey && subject);
if (pushReady) setVapidDetails(subject!, publicKey!, privateKey!);

/**
 * Notifies the given employees (numbers; empty values are skipped). The person doing
 * the action is left out: nobody needs to be told what they just did. `bell: false`
 * sends the phone alert only (messages: the conversation list already counts them).
 */
export async function notify(staffIds: readonly (number | null | undefined)[], notice: Notice, { bell = true }: { bell?: boolean } = {}): Promise<void> {
  try {
    const actor = await getOwnStaffId();
    const recipients = [...new Set(staffIds.filter((id): id is number => typeof id === "number" && id !== actor))];
    if (recipients.length === 0) return;

    const admin = createAdminClient();
    if (bell) {
      const { error } = await admin
        .from("notifications")
        .insert(recipients.map((staff_id) => ({ staff_id, kind: notice.kind, title: notice.title, body: notice.body ?? null, link: notice.link ?? null })));
      if (error) {
        console.error(`Failed to write notification ${notice.kind}:`, error);
        return;
      }
    }
    if (!pushReady) return;

    const { data: devices, error: devicesError } = await admin.from("push_subscriptions").select("id, endpoint, p256dh, auth").in("staff_id", recipients);
    if (devicesError || !devices?.length) return;
    const payload = JSON.stringify({ title: notice.title, body: notice.body ?? "", link: notice.link ?? "/" });
    const gone: number[] = [];
    await Promise.allSettled(
      devices.map(async (device) => {
        try {
          await sendNotification({ endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } }, payload, { TTL: 3600 });
        } catch (err) {
          const status = (err as { statusCode?: number }).statusCode;
          // the browser says this device no longer wants alerts: forget it
          if (status === 404 || status === 410) gone.push(device.id);
          else console.error("Failed to send a push alert:", status ?? err);
        }
      })
    );
    if (gone.length) await admin.from("push_subscriptions").delete().in("id", gone);
  } catch (err) {
    console.error(`Failed to notify (${notice.kind}):`, err);
  }
}

type RequestRow = { id: number; department: string; category: string; other_problem: string | null; created_by_staff_id: number | null; assigned_staff_id: number | null; room: { room_number: string } | null };

async function requestRow(requestId: number): Promise<RequestRow | null> {
  const { data, error } = await createAdminClient().from("reclamations").select("id, department, category, other_problem, created_by_staff_id, assigned_staff_id, room:rooms(room_number)").eq("id", requestId).maybeSingle();
  if (error) console.error(`Failed to read request ${requestId} for a notification:`, error);
  return (data as unknown as RequestRow | null) ?? null;
}

/** "Chambre 1204 · Climatisation inefficace", with the hotel's words for the problem. */
async function requestText(request: RequestRow): Promise<string> {
  // a notification with the problem's code beats none
  const problems = problemCatalog(await orEmpty(readProblems(createAdminClient())));
  return requestLabel(request.room?.room_number, problems.label(request));
}

/** Tells an employee a request is now theirs (nothing is sent to whoever did it themselves). */
export async function notifyRequestAssigned(requestId: number, staffId: number | null | undefined, title = "Une demande vous est confiée") {
  if (!staffId) return;
  const request = await requestRow(requestId);
  if (!request) return;
  await notify([staffId], { kind: "request.assigned", title, body: await requestText(request), link: requestLinkForAssignee(request.department, request.id) });
}

/** Tells whoever created a request that it is resolved. */
export async function notifyRequestResolved(requestId: number) {
  const request = await requestRow(requestId);
  if (!request?.created_by_staff_id) return;
  await notify([request.created_by_staff_id], { kind: "request.resolved", title: "Votre demande est résolue", body: await requestText(request), link: `/requests/${request.id}` });
}

/** Every employee with an access role (for "tell the IT managers"). */
export async function staffWithRole(role: string): Promise<number[]> {
  const { data, error } = await createAdminClient().from("staff").select("id").eq("app_role", role).eq("is_active", true);
  if (error) console.error(`Failed to list ${role} accounts:`, error);
  return (data ?? []).map((s) => s.id as number);
}
