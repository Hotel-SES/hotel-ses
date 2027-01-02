import "server-only";
import { sendNotification, setVapidDetails } from "web-push";
import { createAdminClient } from "@/utils/supabase/admin";
import { requestLabel, requestLinkForAssignee, type NotificationKind } from "@/lib/notifications";
import { problemCatalog } from "@/lib/problems";
import { kindWords } from "@/lib/request-kinds";
import { UNDO_WINDOW_MS } from "@/lib/tickets";
import { FAULT_SERVICE, ROOMS_TAB_LINK, WORKSPACES, workspaceForDepartment } from "@/lib/workspaces";
import { GUEST_LEVELS, GUEST_SERVICES_PATH, READY_TAB_LINK, type GuestLevel } from "@/lib/guest-services";
import { FLOOR_REPORT_PATH } from "@/lib/floor-report";
import { formatLongDay } from "@/lib/calendar";
import { formatDate, formatTime } from "@/lib/datetime";
import { orEmpty, readProblems } from "./lists";
import { getOwnStaffId } from "./session";

export interface Notice {
  kind: NotificationKind;
  title: string;
  body?: string;
  link?: string;
  tag?: string;
  ring?: boolean;
}

const publicKey = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
const privateKey = process.env.VAPID_PRIVATE_KEY;
const subject = process.env.VAPID_SUBJECT || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : undefined);
const pushReady = Boolean(publicKey && privateKey && subject);
if (pushReady) setVapidDetails(subject!, publicKey!, privateKey!);

export async function notify(staffIds: readonly (number | null | undefined)[], notice: Notice, { bell = true, bellText }: { bell?: boolean; bellText?: { title: string; body: string } } = {}): Promise<void> {
  try {
    const actor = await getOwnStaffId();
    const asked = [...new Set(staffIds.filter((id): id is number => typeof id === "number" && id !== actor))];
    if (asked.length === 0) return;

    const admin = createAdminClient();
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

async function requestText(request: RequestRow): Promise<string> {
  const problems = problemCatalog(await orEmpty(readProblems(createAdminClient())));
  return requestLabel(request.room?.room_number, problems.label(request), request.source);
}

export async function notifyRequestAssigned(requestId: number, staffId: number | null | undefined) {
  if (!staffId) return;
  const request = await requestRow(requestId);
  if (!request) return;
  await notify([staffId], { kind: "request.assigned", title: `Une ${kindWords(request.department).one} vous est affectée`, body: await requestText(request), link: requestLinkForAssignee(request.department, request.id) });
}

export async function notifyRequestMoved(requestId: number, fromStaffId: number | null | undefined, toStaffId: number | null | undefined) {
  if ((fromStaffId ?? null) === (toStaffId ?? null)) return;
  await Promise.all([notifyRequestReleased(requestId, fromStaffId), notifyRequestAssigned(requestId, toStaffId)]);
}

async function notifyRequestReleased(requestId: number, staffId: number | null | undefined) {
  if (!staffId) return;
  const request = await requestRow(requestId);
  if (!request) return;
  await notify([staffId], { kind: "request.released", title: `Une ${kindWords(request.department).one} ne vous est plus affectée`, body: await requestText(request) });
}

const resolvedTag = (requestId: number) => `request-${requestId}-resolved`;

const serviceTakers = async (department: string) => (workspaceForDepartment(department) ? onDuty(department) : []);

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

export async function notifyRequestWaiting(requestId: number) {
  const request = await requestRow(requestId);
  if (!request) return;
  const takers = await (request.source === "review" ? onDuty : serviceTakers)(request.department);
  if (takers.length) await notify(takers, { kind: "request.waiting", title: `Nouvelle ${kindWords(request.department).one} à prendre`, body: await requestText(request), link: requestLinkForAssignee(request.department, request.id) });
}

export async function notifyRequestsReleased(department: string, count: number) {
  const workspace = workspaceForDepartment(department);
  if (!workspace || count === 0) return;
  const takers = await serviceTakers(department);
  if (takers.length) await notify(takers, { kind: "request.waiting", title: count > 1 ? `${count} ${kindWords(department).many} à reprendre` : `Une ${kindWords(department).one} à reprendre`, body: "Un collègue de votre service est absent.", link: workspace.path });
}

export async function notifyRoomService(roomId: number, reason: string | null) {
  const { data: room, error } = await createAdminClient().from("rooms").select("room_number").eq("id", roomId).maybeSingle();
  if (error) console.error(`Failed to read room ${roomId} for a notification:`, error);
  if (!room) return;
  const title = `Chambre ${room.room_number} ${reason ? "hors service" : "de nouveau en service"}`;
  await notify(await onDuty("RECEPTION"), { kind: "room.service", title, body: reason ?? undefined, link: `/rooms/${room.room_number}`, tag: `room-${roomId}-service` });
}

export async function notifyRoomVacated(roomId: number, cause: string) {
  const { data: room, error } = await createAdminClient().from("rooms").select("room_number").eq("id", roomId).maybeSingle();
  if (error) console.error(`Failed to read room ${roomId} for a notification:`, error);
  if (!room) return;
  await notify(await onDuty(WORKSPACES.housekeeping.department), { kind: "room.moved", title: `Chambre ${room.room_number} délogée, à nettoyer`, body: cause, link: ROOMS_TAB_LINK, tag: `room-${roomId}-moved` });
}

export async function guestServiceText(serviceId: number) {
  const admin = createAdminClient();
  const { data, error } = await admin.from("guest_services").select("type, guest_level, due_at, created_by_staff_id, room:rooms(room_number)").eq("id", serviceId).maybeSingle();
  if (error) console.error(`Failed to read guest service ${serviceId}:`, error);
  const service = data as unknown as { type: string; guest_level: GuestLevel; due_at: string; created_by_staff_id: number | null; room: { room_number: string } } | null;
  if (!service) return null;
  const { data: item } = await admin.from("list_items").select("label").eq("list", "guest_service").eq("code", service.type).maybeSingle();
  return { room: service.room.room_number, label: (item?.label as string | undefined) ?? service.type, level: service.guest_level, due: service.due_at, by: service.created_by_staff_id };
}

const TO_PREPARE = { new: "Service client à préparer", edited: "Service client modifié", cancelled: "Service client annulé", reopened: "Service client à refaire", moved: "Service client : nouvelle chambre" };

export async function notifyGuestServiceToPrepare(serviceId: number, what: keyof typeof TO_PREPARE) {
  const service = await guestServiceText(serviceId);
  if (!service) return;
  const level = service.level === "STANDARD" ? "" : ` · ${GUEST_LEVELS[service.level].label}`;
  await notify(await onDuty(WORKSPACES.housekeeping.department), {
    kind: "guest_service.todo",
    title: `${TO_PREPARE[what]}${level}`,
    body: `Chambre ${service.room} · ${service.label} · ${formatDate(service.due).slice(0, 5)} à ${formatTime(service.due)}`,
    link: GUEST_SERVICES_PATH,
    tag: `guest-service-${serviceId}`,
  });
}

export async function notifyGuestServicesMoved(roomId: number) {
  const { data, error } = await createAdminClient().from("guest_services").select("id, resident:residents!inner(status)").eq("room_id", roomId).eq("status", "OPEN").eq("resident.status", "ACTIVE");
  if (error) console.error(`Failed to read the guest services of room ${roomId}:`, error);
  await Promise.all((data ?? []).map((s) => notifyGuestServiceToPrepare(s.id as number, "moved")));
}

export async function notifyFloorReportSigned(day: string, version: number) {
  await notify(await onDuty("RECEPTION"), {
    kind: "floor_report.signed",
    title: version > 1 ? "Rapport étages corrigé" : "Rapport étages signé",
    body: formatLongDay(day),
    link: `${FLOOR_REPORT_PATH}?jour=${day}`,
    tag: `floor-report-${day}`,
  });
}

export async function notifyGuestServiceReady(serviceId: number) {
  const [service, reception, direction, admins] = await Promise.all([guestServiceText(serviceId), onDuty("RECEPTION"), staffWithRole("gm"), staffWithRole("admin")]);
  if (!service) return;
  await notify([service.by, ...reception, ...direction, ...admins], {
    kind: "guest_service.ready",
    title: `Chambre ${service.room} : service prêt`,
    body: `${service.label} · photo à voir`,
    link: READY_TAB_LINK,
    tag: `guest-service-${serviceId}`,
  });
}

type Told = { staffId: number; link: string; title: string; undone: string };

async function resolvedAudience(request: RequestRow): Promise<Told[]> {
  const { complaint } = request;
  const { one } = kindWords(request.department);
  const told: Told[] = [];
  const add = (staffId: number | null | undefined, link: string, title: string, undone: string) => {
    if (staffId && !told.some((t) => t.staffId === staffId)) told.push({ staffId, link, title, undone });
  };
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

export async function notifyRequestResolved(requestId: number) {
  const request = await requestRow(requestId);
  if (!request) return;
  const [body, told] = await Promise.all([requestText(request), resolvedAudience(request)]);
  await Promise.all(told.map((t) => notify([t.staffId], { kind: "request.resolved", title: t.title, body, link: t.link, tag: resolvedTag(request.id) })));
}

export async function notifyRequestReopened(requestId: number, previousAssignee: number | null) {
  const request = await requestRow(requestId);
  if (!request) return;
  const people = [...new Set([...(await serviceTakers(request.department)), ...(previousAssignee ? [previousAssignee] : [])])];
  if (people.length) await notify(people, { kind: "request.waiting", title: `${kindWords(request.department).label} rouverte`, body: await requestText(request), link: requestLinkForAssignee(request.department, request.id) });
}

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

export async function staffWithRole(role: string): Promise<number[]> {
  const { data, error } = await createAdminClient().from("staff").select("id").eq("app_role", role).eq("is_active", true);
  if (error) console.error(`Failed to list ${role} accounts:`, error);
  return (data ?? []).map((s) => s.id as number);
}
