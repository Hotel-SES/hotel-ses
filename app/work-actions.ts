"use server";

import { db, failed, ok, record, refuse, revalidateApp } from "@/lib/server/actions-kit";
import { historyScope } from "@/lib/server/history";
import { getOwnStaff, getSession, NOT_ALLOWED } from "@/lib/server/session";
import { notifyRequestAssigned, notifyRequestResolved } from "@/lib/server/notify";
import { can } from "@/lib/permissions";
import { isTeamMember, workspaceForDepartment } from "@/lib/workspaces";
import { HISTORY_PAGE, REQUEST_STATUS_COLUMNS, NOTE_NEEDED, cleanResolutionNote, type RequestStatusFields } from "@/lib/tickets";
import { TICKET_SELECT } from "@/utils/loadHotelData";
import type { Reclamation } from "@/utils/roomsData";
import { requestClash, stillAs } from "@/lib/server/clash";

/**
 * The team workspaces' two actions: take a request in charge and resolve it, for
 * the requests of one's own service only; and « Historique », what was resolved. A team lead (supervisor) or the admin can
 * do either on behalf of a team member: the request then keeps who clicked
 * (acknowledged_by / resolved_by) and who it was done for (assigned), and the
 * activity log says both.
 */

type Person = { id: number; name: string };

/** A request's status fields, for « Annuler » (app/bulk-actions.ts undoRequestStatus). */
const statusOf = ({ department: _department, ...fields }: RequestStatusFields & { department: string }): RequestStatusFields => fields;

/** Everything both actions need, or the refusal to return. */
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

  // for oneself, or (team lead, admin) for a member of the team
  let doneFor: Person;
  let onBehalfOf: Person | null = null;
  if (forStaffId !== undefined && forStaffId !== me?.id) {
    if (!(me?.isSupervisor && self) && session.role !== "admin") return { ready: false as const, refusal: refuse("Seul le chef de service peut agir pour le compte d’un collègue.") };
    const { data: member } = await supabase.from("staff").select("id, full_name, department").eq("id", forStaffId).maybeSingle();
    if (!member || !isTeamMember(member, workspace)) return { ready: false as const, refusal: refuse("Cette personne ne fait pas partie de l’équipe.") };
    doneFor = { id: member.id, name: member.full_name };
    onBehalfOf = doneFor;
  } else {
    if (!self) return { ready: false as const, refusal: refuse("Votre fiche d’employé n’est pas dans ce service : choisissez le membre de l’équipe concerné.") };
    doneFor = self;
  }
  return { ready: true as const, supabase, ticket, me, doneFor, onBehalfOf };
}

/** Takes an open request in charge: it is assigned to the person it is done by (or for) and is in progress. Refused once someone else took, resolved or deleted it. */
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

  if (onBehalfOf) await notifyRequestAssigned(reclamationId, onBehalfOf.id);
  await record("request.acknowledge", reclamationId, { assigned_staff_id: doneFor.id }, onBehalfOf);
  revalidateApp();
  return ok({ assignedTo: doneFor, before: statusOf(ticket) });
}

/** Marks a request resolved, with a note on what was done. Done for a colleague, an unassigned request also becomes theirs. */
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
        // nobody had it, or it is resolved for someone: it is that person's
        ...(ticket.assigned_staff_id === null || onBehalfOf ? { assigned_staff_id: doneFor.id } : {}),
      })
      .eq("id", reclamationId),
    // the state just read, which decided who it is for
    { status: ticket.status, assigned_staff_id: ticket.assigned_staff_id }
  ).select("id");
  if (error) return failed("resolve request", error);
  if (!resolved?.length) return requestClash(supabase, reclamationId);

  await notifyRequestResolved(reclamationId);
  await record("request.resolve", reclamationId, { note: resolution_note }, onBehalfOf);
  revalidateApp();
  return ok({ assignedTo: doneFor, before: statusOf(ticket) });
}

/** Most lines « Historique » reads at once. */
const HISTORY_MAX = 600;

/**
 * « Historique »: the resolved requests one may see (lib/server/history.ts), newest first.
 * `department` picks a service for whoever sees them all, `staffId` a person for them or a
 * chef; `room` a room number.
 */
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
  // whoever had it did the work; else whoever marked it resolved (lib/tickets.ts doneBy)
  if (person !== undefined) query = query.or(`assigned_staff_id.eq.${person},and(assigned_staff_id.is.null,resolved_by_staff_id.eq.${person})`);
  const { data, error } = await query.order("resolved_at", { ascending: false }).order("id", { ascending: false }).limit(count + 1);
  if (error) return failed("read history", error);
  const tickets = data as unknown as Reclamation[];
  return ok({ tickets: tickets.slice(0, count), more: tickets.length > count && count < HISTORY_MAX });
}
