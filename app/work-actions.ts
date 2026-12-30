"use server";

import { db, failed, ok, record, refuse, revalidateApp, type Db } from "@/lib/server/actions-kit";
import { historyScope } from "@/lib/server/history";
import { getOwnStaff, getSession, NOT_ALLOWED } from "@/lib/server/session";
import { notifyRequestMoved, notifyRequestResolved } from "@/lib/server/notify";
import { can } from "@/lib/permissions";
import { isTeamMember, workspaceForDepartment } from "@/lib/workspaces";
import { HISTORY_PAGE, REQUEST_STATUS_COLUMNS, NOTE_NEEDED, cleanResolutionNote, type RequestStatusFields } from "@/lib/tickets";
import { TICKET_SELECT } from "@/utils/loadHotelData";
import type { Reclamation } from "@/utils/roomsData";
import { requestClash, stillAs } from "@/lib/server/clash";

type Person = { id: number; name: string };

const statusOf = ({ department: _department, ...fields }: RequestStatusFields & { department: string }): RequestStatusFields => fields;

async function open(reclamationId: number, forStaffId: number | undefined) {
  const session = await getSession();
  if (!session || session.mustChangePassword) return { ready: false as const, refusal: NOT_ALLOWED };
  const supabase = await db();
  const { data: ticket, error } = await supabase.from("reclamations").select(`department, ${REQUEST_STATUS_COLUMNS}`).eq("id", reclamationId).maybeSingle();
  if (error) return { ready: false as const, refusal: failed("read request", error) };
  if (!ticket) return { ready: false as const, refusal: await requestClash(supabase, reclamationId) };

  const workspace = workspaceForDepartment(ticket.department);
  if (!workspace || !can(session.rights, workspace.capability)) return { ready: false as const, refusal: NOT_ALLOWED };

  const me = await getOwnStaff();
  const self: Person | null = me && isTeamMember(me, workspace) ? { id: me.id, name: me.fullName } : null;

  const lead = session.role === "admin" || Boolean(me?.isSupervisor && self);
  let doneFor: Person;
  let onBehalfOf: Person | null = null;
  if (forStaffId !== undefined && forStaffId !== me?.id) {
    if (!lead) return { ready: false as const, refusal: refuse("Seul le chef de service peut agir pour le compte d’un collègue.") };
    const { data: member } = await supabase.from("staff").select("id, full_name, department").eq("id", forStaffId).eq("is_active", true).maybeSingle();
    if (!member || !isTeamMember(member, workspace)) return { ready: false as const, refusal: refuse("Cette personne ne fait pas partie de l’équipe.") };
    doneFor = { id: member.id, name: member.full_name };
    onBehalfOf = doneFor;
  } else {
    if (!self) return { ready: false as const, refusal: refuse("Votre fiche d’employé n’est pas dans ce service : choisissez le membre de l’équipe concerné.") };
    doneFor = self;
  }
  return { ready: true as const, supabase, ticket, me, lead, doneFor, onBehalfOf };
}

async function recordAssigned(supabase: Db, reclamationId: number, fromStaffId: number | null, to: Person) {
  const { data: from } = fromStaffId === null || fromStaffId === to.id ? { data: null } : await supabase.from("staff").select("full_name").eq("id", fromStaffId).maybeSingle();
  await record("request.assign", reclamationId, { assigned_staff_id: to.id, to: to.name, ...(from ? { previous_staff_id: fromStaffId, from: from.full_name } : {}) });
}

export async function takeRequest(reclamationId: number, forStaffId?: number) {
  const ctx = await open(reclamationId, forStaffId);
  if (!ctx.ready) return ctx.refusal;
  const { supabase, ticket, me, doneFor, onBehalfOf } = ctx;
  if (ticket.status !== "OPEN") return requestClash(supabase, reclamationId);

  const { data: taken, error } = await supabase
    .from("reclamations")
    .update({ status: "IN_PROGRESS", acknowledged_at: new Date().toISOString(), acknowledged_by_staff_id: me?.id ?? null, assigned_staff_id: doneFor.id })
    .eq("id", reclamationId)
    .eq("status", "OPEN")
    .select("id");
  if (error) return failed("take request", error);
  if (!taken?.length) return requestClash(supabase, reclamationId);

  await notifyRequestMoved(reclamationId, ticket.assigned_staff_id, doneFor.id);
  if (onBehalfOf) await recordAssigned(supabase, reclamationId, ticket.assigned_staff_id, doneFor);
  else await record("request.acknowledge", reclamationId, { assigned_staff_id: doneFor.id });
  revalidateApp();
  return ok({ assignedTo: doneFor, before: statusOf(ticket) });
}

export async function reassignRequest(reclamationId: number, toStaffId: number, seenStaffId: number | null) {
  const ctx = await open(reclamationId, toStaffId);
  if (!ctx.ready) return ctx.refusal;
  const { supabase, ticket, lead, doneFor } = ctx;
  if (!lead) return refuse("Seul le chef de service peut affecter une requête à quelqu’un d’autre.");
  if (ticket.status === "OPEN" || ticket.status === "RESOLVED" || ticket.assigned_staff_id !== seenStaffId) return requestClash(supabase, reclamationId);
  if (doneFor.id === seenStaffId) return refuse(`Elle est déjà affectée à ${doneFor.name}.`);

  const { data: moved, error } = await stillAs(supabase.from("reclamations").update({ assigned_staff_id: doneFor.id }).eq("id", reclamationId), {
    status: ticket.status,
    assigned_staff_id: seenStaffId,
  }).select("id");
  if (error) return failed("reassign request", error);
  if (!moved?.length) return requestClash(supabase, reclamationId);

  await notifyRequestMoved(reclamationId, seenStaffId, doneFor.id);
  await recordAssigned(supabase, reclamationId, seenStaffId, doneFor);
  revalidateApp();
  return ok({ assignedTo: doneFor });
}

export async function resolveRequest(reclamationId: number, note: string, forStaffId?: number) {
  const resolution_note = cleanResolutionNote(note);
  if (!resolution_note) return refuse(NOTE_NEEDED);
  const ctx = await open(reclamationId, forStaffId);
  if (!ctx.ready) return ctx.refusal;
  const { supabase, ticket, me, doneFor, onBehalfOf } = ctx;
  if (ticket.status === "RESOLVED") return requestClash(supabase, reclamationId);

  const { data: resolved, error } = await stillAs(
    supabase
      .from("reclamations")
      .update({
        status: "RESOLVED",
        resolved_at: new Date().toISOString(),
        resolved_by_staff_id: me?.id ?? null,
        resolution_note,
        ...(ticket.assigned_staff_id === null || onBehalfOf ? { assigned_staff_id: doneFor.id } : {}),
      })
      .eq("id", reclamationId),
    { status: ticket.status, assigned_staff_id: ticket.assigned_staff_id }
  ).select("id");
  if (error) return failed("resolve request", error);
  if (!resolved?.length) return requestClash(supabase, reclamationId);

  await notifyRequestResolved(reclamationId);
  await record("request.resolve", reclamationId, { note: resolution_note }, onBehalfOf);
  revalidateApp();
  return ok({ assignedTo: doneFor, before: statusOf(ticket) });
}

const HISTORY_MAX = 600;

export async function workHistory({ department, room, staffId, limit = HISTORY_PAGE }: { department?: string; room?: string; staffId?: number; limit?: number } = {}) {
  const session = await getSession();
  if (!session || session.mustChangePassword) return NOT_ALLOWED;
  const scope = await historyScope(session);
  if (!scope) return NOT_ALLOWED;
  const nothing = ok({ tickets: [] as Reclamation[], more: false });
  if (scope.sees === "own" && scope.staffId === null) return nothing;
  const person = scope.sees === "own" ? scope.staffId! : staffId;
  if (person !== undefined && !Number.isSafeInteger(person)) return refuse("Personne non valide.");
  const service = scope.sees === "services" ? department : scope.department;
  const count = Math.min(Math.max(Math.trunc(Number(limit)) || HISTORY_PAGE, 1), HISTORY_MAX);

  const supabase = await db();
  let query = supabase.from("reclamations").select(TICKET_SELECT).eq("status", "RESOLVED").not("resolved_at", "is", null);
  if (service) query = query.eq("department", String(service));
  if (room) {
    const { data: found, error } = await supabase.from("rooms").select("id").eq("room_number", String(room)).maybeSingle();
    if (error) return failed("read room", error);
    if (!found) return nothing;
    query = query.eq("room_id", found.id);
  }
  if (person !== undefined) query = query.or(`assigned_staff_id.eq.${person},and(assigned_staff_id.is.null,resolved_by_staff_id.eq.${person})`);
  const { data, error } = await query.order("resolved_at", { ascending: false }).order("id", { ascending: false }).limit(count + 1);
  if (error) return failed("read history", error);
  const tickets = data as unknown as Reclamation[];
  return ok({ tickets: tickets.slice(0, count), more: tickets.length > count && count < HISTORY_MAX });
}
