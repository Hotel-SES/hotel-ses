import "server-only";
import { sendNotification, setVapidDetails } from "web-push";
import { createAdminClient } from "@/utils/supabase/admin";
import { requestLabel, requestLinkForAssignee, type NotificationKind } from "@/lib/notifications";
import { problemCatalog } from "@/lib/problems";
import { kindWords } from "@/lib/request-kinds";
import { UNDO_WINDOW_MS } from "@/lib/tickets";
import { FAULT_SERVICE, WORKSPACES, workspaceForDepartment } from "@/lib/workspaces";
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
  /** Phone alerts with the same tag replace each other on the device (app/sw.ts). */
  tag?: string;
  /** An incoming meeting: delivered at once or not at all (1 min), stays on screen and vibrates. */
  ring?: boolean;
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
 * `bellText`: other words under the bell, where a line outlives what the alert quotes.
 */
export async function notify(staffIds: readonly (number | null | undefined)[], notice: Notice, { bell = true, bellText }: { bell?: boolean; bellText?: { title: string; body: string } } = {}): Promise<void> {
  try {
    const actor = await getOwnStaffId();
    const asked = [...new Set(staffIds.filter((id): id is number => typeof id === "number" && id !== actor))];
    if (asked.length === 0) return;

    const admin = createAdminClient();
    // a disabled account is told nothing
    const { data: active, error: activeError } = await admin.from("staff").select("id").in("id", asked).eq("is_active", true);
    if (activeError) console.error("Failed to read who may be notified:", activeError);
    const recipients = (active ?? []).map((row) => row.id as number);
    if (recipients.length === 0) return;
    if (bell) {
      const { error } = await admin
        .from("notifications")
        .insert(recipients.map((staff_id) => ({ staff_id, kind: notice.kind, title: bellText?.title ?? notice.title, body: bellText?.body ?? notice.body ?? null, link: notice.link ?? null })));
      if (error) {
        console.error(`Failed to write notification ${notice.kind}:`, error);
        return;
      }
    }
    await pushTo(recipients, notice);
  } catch (err) {
    console.error(`Failed to notify (${notice.kind}):`, err);
  }
}

/** The phone alert alone, to these employees' devices (no actor check, no bell line). */
export async function pushTo(recipients: readonly number[], notice: Omit<Notice, "kind">): Promise<void> {
  if (!pushReady || recipients.length === 0) return;
  const admin = createAdminClient();
  const { data: devices, error: devicesError } = await admin.from("push_subscriptions").select("id, endpoint, p256dh, auth").in("staff_id", recipients);
  if (devicesError) console.error("Failed to read the devices for a push alert:", devicesError);
  if (devicesError || !devices?.length) return;
  const payload = JSON.stringify({ title: notice.title, body: notice.body ?? "", link: notice.link ?? "/", tag: notice.tag, ring: notice.ring === true });
  const delivery = notice.ring ? { TTL: 60, urgency: "high" as const } : { TTL: 3600 };
  const gone: number[] = [];
  await Promise.allSettled(
    devices.map(async (device) => {
      try {
        await sendNotification({ endpoint: device.endpoint, keys: { p256dh: device.p256dh, auth: device.auth } }, payload, delivery);
      } catch (err) {
        const status = (err as { statusCode?: number }).statusCode;
        // the browser says this device no longer wants alerts: forget it
        if (status === 404 || status === 410) gone.push(device.id);
        else console.error("Failed to send a push alert:", status ?? err);
      }
    })
  );
  if (gone.length) await admin.from("push_subscriptions").delete().in("id", gone);
}

type RequestRow = { id: number; source: string | null; department: string; category: string; other_problem: string | null; created_by_staff_id: number | null; assigned_staff_id: number | null; complaint: { id: number; created_by_staff_id: number | null } | null; room: { room_number: string } | null };

async function requestRow(requestId: number): Promise<RequestRow | null> {
  const { data, error } = await createAdminClient().from("reclamations").select("id, source, department, category, other_problem, created_by_staff_id, assigned_staff_id, complaint:complaint_id(id, created_by_staff_id), room:rooms(room_number)").eq("id", requestId).maybeSingle();
  if (error) console.error(`Failed to read request ${requestId} for a notification:`, error);
  return (data as unknown as RequestRow | null) ?? null;
}

/** "Chambre 1204 · Climatisation inefficace", with the hotel's words for the problem. */
async function requestText(request: RequestRow): Promise<string> {
  // a notification with the problem's code beats none
  const problems = problemCatalog(await orEmpty(readProblems(createAdminClient())));
  return requestLabel(request.room?.room_number, problems.label(request), request.source);
}

/** Tells an employee a request is now theirs (nothing is sent to whoever did it themselves). */
export async function notifyRequestAssigned(requestId: number, staffId: number | null | undefined) {
  if (!staffId) return;
  const request = await requestRow(requestId);
  if (!request) return;
  await notify([staffId], { kind: "request.assigned", title: `Une ${kindWords(request.department).one} vous est confiée`, body: await requestText(request), link: requestLinkForAssignee(request.department, request.id) });
}

/** One tag per request's « résolue » alert, so a later alert about it replaces it on the phone. */
const resolvedTag = (requestId: number) => `request-${requestId}-resolved`;

/**
 * Who can act on a service's waiting requests: its active members able to take one now
 * (staff_available_now) and its team leads, who hand them out. None for a service
 * without a team page: its requests stay with reception.
 */
const serviceTakers = async (department: string) => (workspaceForDepartment(department) ? onDuty(department) : []);

/** A service's people at work now, and its team leads. */
async function onDuty(department: string): Promise<number[]> {
  const admin = createAdminClient();
  const [available, leads] = await Promise.all([
    admin.rpc("staff_available_now", { p_department: department }),
    admin.from("staff").select("id").eq("department", department).eq("is_supervisor", true).eq("is_active", true),
  ]);
  if (available.error) console.error(`Failed to read who can take a request in ${department}:`, available.error);
  if (leads.error) console.error(`Failed to read the team leads of ${department}:`, leads.error);
  const ids = [...((available.data as number[] | null) ?? []), ...(leads.data ?? []).map((row) => row.id as number)];
  return [...new Set(ids.map(Number))];
}

/** Tells a service a new request waits for someone to take it. From a review, reception hears of its own too: marketing wrote it. */
export async function notifyRequestWaiting(requestId: number) {
  const request = await requestRow(requestId);
  if (!request) return;
  const takers = await (request.source === "review" ? onDuty : serviceTakers)(request.department);
  if (takers.length) await notify(takers, { kind: "request.waiting", title: `Nouvelle ${kindWords(request.department).one} à prendre`, body: await requestText(request), link: requestLinkForAssignee(request.department, request.id) });
}

/** Tells a service that an absent colleague's requests are back for someone to take. */
export async function notifyRequestsReleased(department: string, count: number) {
  const workspace = workspaceForDepartment(department);
  if (!workspace || count === 0) return;
  const takers = await serviceTakers(department);
  if (takers.length) await notify(takers, { kind: "request.waiting", title: count > 1 ? `${count} ${kindWords(department).many} à reprendre` : `Une ${kindWords(department).one} à reprendre`, body: "Un collègue de votre service est absent.", link: workspace.path });
}

/** Tells reception a room is out of service (`reason`), or back (null). */
export async function notifyRoomService(roomId: number, reason: string | null) {
  const { data: room, error } = await createAdminClient().from("rooms").select("room_number").eq("id", roomId).maybeSingle();
  if (error) console.error(`Failed to read room ${roomId} for a notification:`, error);
  if (!room) return;
  const title = `Chambre ${room.room_number} ${reason ? "hors service" : "de nouveau en service"}`;
  await notify(await onDuty("RECEPTION"), { kind: "room.service", title, body: reason ?? undefined, link: `/rooms/${room.room_number}`, tag: `room-${roomId}-service` });
}

type Told = { staffId: number; link: string; title: string; undone: string };

/**
 * Who hears that a request is resolved: its author, and for an intervention made from a
 * réclamation the author of that one too. Theirs opens the réclamation, which is what is left to close.
 * A repaired room also goes to the head of housekeeping, who checks it.
 */
async function resolvedAudience(request: RequestRow): Promise<Told[]> {
  const { complaint } = request;
  const { one } = kindWords(request.department);
  const told: Told[] = [];
  const add = (staffId: number | null | undefined, link: string, title: string, undone: string) => {
    if (staffId && !told.some((t) => t.staffId === staffId)) told.push({ staffId, link, title, undone });
  };
  // marketing follows its réclamations on its own page
  const link = request.source === "review" ? "/marketing/reviews" : `/requests/${complaint?.id ?? request.id}`;
  add(request.created_by_staff_id, link, `Votre ${one} est résolue`, `Votre ${one} n’est plus résolue`);
  add(complaint?.created_by_staff_id, link, `L’${one} de votre réclamation est résolue`, `L’${one} de votre réclamation n’est plus résolue`);
  if (request.department === FAULT_SERVICE) {
    const { data, error } = await createAdminClient().from("staff").select("id").eq("department", WORKSPACES.housekeeping.department).eq("is_supervisor", true).eq("is_active", true);
    if (error) console.error("Failed to read the head of housekeeping:", error);
    for (const { id } of data ?? []) add(id as number, WORKSPACES.housekeeping.path, "Chambre réparée, à contrôler", "Chambre finalement pas réparée");
  }
  return told;
}

/** Tells them it is resolved. */
export async function notifyRequestResolved(requestId: number) {
  const request = await requestRow(requestId);
  if (!request) return;
  const [body, told] = await Promise.all([requestText(request), resolvedAudience(request)]);
  await Promise.all(told.map((t) => notify([t.staffId], { kind: "request.resolved", title: t.title, body, link: t.link, tag: resolvedTag(request.id) })));
}

/**
 * A resolved request was reopened: the service is told it waits again (as a new one),
 * and so is whoever had it.
 */
export async function notifyRequestReopened(requestId: number, previousAssignee: number | null) {
  const request = await requestRow(requestId);
  if (!request) return;
  const people = [...new Set([...(await serviceTakers(request.department)), ...(previousAssignee ? [previousAssignee] : [])])];
  if (people.length) await notify(people, { kind: "request.waiting", title: `${kindWords(request.department).label} rouverte`, body: await requestText(request), link: requestLinkForAssignee(request.department, request.id) });
}

/**
 * A resolve was undone (« Annuler »): the « résolue » notification is no longer true.
 * Its line leaves the creator's bell (the bell drops it live), and on the creator's
 * phones the alert, if still shown, is replaced by « rouverte » without ringing again.
 * A browser cannot take back an alert silently; replacing it is the honest way.
 *
 * Only the person who resolved can undo, within UNDO_WINDOW_MS (lib/tickets.ts), so the
 * line to withdraw is the creator's newest « résolue » line for this request, written
 * in that window; older ones (resolved, reopened, resolved again) stay. Not compared
 * with the request's resolved_at: that time comes from another clock than the line's.
 * Nothing to withdraw when the creator resolved it: nobody is told of their own action.
 */
export async function withdrawRequestResolved(requestId: number) {
  try {
    const request = await requestRow(requestId);
    if (!request) return;
    const actor = await getOwnStaffId();
    const [body, told] = await Promise.all([requestText(request), resolvedAudience(request)]);
    const admin = createAdminClient();
    const since = new Date(Date.now() - UNDO_WINDOW_MS - 60_000).toISOString();
    await Promise.all(
      told
        .filter((a) => a.staffId !== actor)
        .map(async (a) => {
          const { data: line, error: readError } = await admin
            .from("notifications")
            .select("id")
            .eq("staff_id", a.staffId)
            .eq("kind", "request.resolved")
            .eq("link", a.link)
            .eq("title", a.title)
            .eq("body", body)
            .gte("created_at", since)
            .order("id", { ascending: false })
            .limit(1)
            .maybeSingle();
          if (readError) console.error(`Failed to find the resolved notification of request ${requestId}:`, readError);
          if (line) {
            const { error } = await admin.from("notifications").delete().eq("id", line.id);
            if (error) console.error(`Failed to withdraw the resolved notification of request ${requestId}:`, error);
          }
          await notify([a.staffId], { kind: "request.reopened", title: a.undone, body, link: a.link, tag: resolvedTag(request.id) }, { bell: false });
        })
    );
  } catch (err) {
    console.error(`Failed to withdraw the resolved notification of request ${requestId}:`, err);
  }
}

/** Every employee with an access role (for "tell the IT managers"). */
export async function staffWithRole(role: string): Promise<number[]> {
  const { data, error } = await createAdminClient().from("staff").select("id").eq("app_role", role).eq("is_active", true);
  if (error) console.error(`Failed to list ${role} accounts:`, error);
  return (data ?? []).map((s) => s.id as number);
}
