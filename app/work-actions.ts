"use server";

import { db, failed, ok, record, refuse, revalidateApp } from "@/lib/server/actions-kit";
import { getOwnStaff, getSession, NOT_ALLOWED } from "@/lib/server/session";
import { notifyRequestAssigned, notifyRequestResolved } from "@/lib/server/notify";
import { can } from "@/lib/permissions";
import { isTeamMember, workspaceForDepartment } from "@/lib/workspaces";
import { REQUEST_STATUS_COLUMNS, type RequestStatusFields } from "@/lib/tickets";
import { requestClash, stillAs } from "@/lib/server/clash";

/**
 * The team workspaces' two actions: take a request in charge and resolve it, for
 * the requests of one's own service only. A team lead (supervisor) or the admin can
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

/** Marks a request resolved. Done for a colleague, an unassigned request also becomes theirs. */
export async function resolveRequest(reclamationId: number, forStaffId?: number) {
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
  await record("request.resolve", reclamationId, {}, onBehalfOf);
  revalidateApp();
  return ok({ assignedTo: doneFor, before: statusOf(ticket) });
}
