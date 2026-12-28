"use server";

import { hotelWallTimeToISO } from "@/lib/datetime";
import { db, failed, offeredJob, ok, record, refuse, revalidateApp, type Db } from "@/lib/server/actions-kit";
import { deny, getOwnStaff, getOwnStaffId, getSession, NOT_ALLOWED } from "@/lib/server/session";
import { createAdminClient } from "@/utils/supabase/admin";
import { FAULT_SERVICE, workspaceForDepartment } from "@/lib/workspaces";
import { NOTE_NEEDED, cleanResolutionNote, isRequestSeen, REOPEN_DAYS, REQUEST_STATUS_COLUMNS, reopenable, type RequestSeen, type RequestStatusFields } from "@/lib/tickets";
import { can } from "@/lib/permissions";
import { requestKind } from "@/lib/request-kinds";
import { clash, requestClash, roomClash, stale, stillAs } from "@/lib/server/clash";
import type { HotelRoom } from "@/utils/roomsData";
import { nextStay } from "@/lib/rooms";
import { approvePerson, createPerson, otherActiveAdmins, removalProblem, removeSignIn, setAppMetadata } from "@/lib/server/people";
import { notify, notifyRequestAssigned, notifyRequestReopened, notifyRequestResolved, notifyRequestsReleased, notifyRequestWaiting, notifyRoomService, staffWithRole } from "@/lib/server/notify";
import { OTHER_PROBLEM, labelProblem, tidyLabel } from "@/lib/problems";
import type { Role } from "@/lib/roles";
import { loadProblemCatalog } from "@/lib/server/lists";

/** Only an administrator makes someone an administrator, or changes an administrator. */
const ADMIN_ONLY = "Seul un administrateur peut gérer la fiche d’un administrateur.";

/**
 * Hotel operations. Every action starts with `deny(capability)` (lib/permissions.ts): the caller's
 * role comes from the verified session, the admin has every capability, and the database
 * rules (supabase/migrations_accounts.sql) enforce the same split again. Every action that
 * changes something ends with `record(...)`: one line in the activity log.
 * Sign-in lives in app/auth-actions.ts, account and room inventory in app/admin-actions.ts.
 */

// =====================================================================
// SHARED HELPERS (not exported: only exported async functions are server actions)
// =====================================================================

/**
 * The service and problem a request may be saved with: a service that receives
 * requests (« Configuration »), and an item of the list offered under it, or « Autre » with
 * its words (2 to 60 characters). `keep`: an edited request's current service and
 * problem stay allowed, even switched off or archived. The database checks the
 * service again (trigger reclamations_service_receives).
 */
async function checkProblem(
  supabase: Db,
  input: { department: string; category: string; otherProblem?: string | null },
  keep?: { department?: string | null; category?: string | null }
): Promise<{ ok: true; category: string; other_problem: string | null } | { ok: false; error: string }> {
  if (input.department !== keep?.department) {
    const { data, error } = await supabase.from("departments").select("code").eq("code", input.department).eq("receives_requests", true).maybeSingle();
    if (error) console.error("Failed to check the service:", error);
    if (!data) return { ok: false, error: "Ce service ne reçoit pas de requêtes." };
  }
  if (input.category === OTHER_PROBLEM) {
    const words = tidyLabel(input.otherProblem ?? "");
    const problem = labelProblem(words);
    return problem ? { ok: false, error: `Précisez le problème : ${problem.charAt(0).toLowerCase()}${problem.slice(1)}` } : { ok: true, category: OTHER_PROBLEM, other_problem: words };
  }
  if (input.category !== keep?.category) {
    const { data, error } = await supabase
      .from("list_items")
      .select("id")
      .eq("list", "problem")
      .eq("code", input.category)
      .eq("department", input.department)
      .is("archived_at", null)
      .maybeSingle();
    if (error) console.error("Failed to check the problem:", error);
    if (!data) return { ok: false, error: "Ce problème n’est pas proposé pour ce service." };
  }
  return { ok: true, category: input.category, other_problem: null };
}

/** Puts a room out of service, unless it already is. `undo`: back as it was, when what follows fails. */
async function takeRoomOut(supabase: Db, roomId: number, problem: { category: string; other_problem: string | null }) {
  const reason = problem.other_problem ?? (await loadProblemCatalog()).codeLabel(problem.category);
  const { data, error } = await supabase.from("rooms").update({ out_of_service_at: new Date().toISOString(), out_of_service_reason: reason }).eq("id", roomId).is("out_of_service_at", null).select("id");
  const changed = Boolean(data?.length);
  return {
    error,
    undo: async () => {
      if (!changed) return;
      const { error: undoError } = await supabase.from("rooms").update({ out_of_service_at: null, out_of_service_reason: null }).eq("id", roomId);
      if (undoError) console.error(`Failed to put room ${roomId} back in service:`, undoError);
    },
    announce: async () => {
      if (!changed) return;
      await notifyRoomService(roomId, reason);
      await record("room.out", roomId, { reason });
    },
  };
}

// =====================================================================
// RECEPTION ACTIONS
// =====================================================================

export async function createRapidReclamation(data: {
  roomId: number;
  department: string;
  category: string;
  /** The words with « Autre ». */
  otherProblem?: string | null;
  description: string;
  isConfidential?: boolean;
  priority?: "EMERGENCY" | "HIGH" | "STANDARD";
  residentId?: number | null;
  /** The réclamation this intervention answers: same room (trigger request_complaint_check). */
  complaintId?: number;
  /** The room takes no client until it is put back in service (rooms.service). */
  outOfService?: boolean;
}) {
  const denied = (await deny("requests.create")) ?? (data.outOfService ? await deny("rooms.service") : null);
  if (denied) return denied;
  const supabase = await db();
  // tickets keep the department code the form sends (the same codes as departments and staff)
  const targetDepartment = data.department;
  const problem = await checkProblem(supabase, data);
  if (!problem.ok) return refuse(problem.error);

  // The author is the employee behind the signed-in account (none when the account
  // has no linked employee). Nobody is given it: someone of the service takes it, or a
  // team lead hands it out.
  const reporterId = await getOwnStaffId();
  const out = data.outOfService ? await takeRoomOut(supabase, data.roomId, problem) : null;
  if (out?.error) return failed("put room out of service", out.error);

  const { data: inserted, error } = await supabase.from("reclamations").insert([
    {
      room_id: data.roomId,
      resident_id: data.residentId || null,
      created_by_staff_id: reporterId,
      assigned_staff_id: null,
      department: targetDepartment,
      category: problem.category,
      other_problem: problem.other_problem,
      description: data.description,
      priority: data.priority || "STANDARD",
      status: "OPEN",
      is_confidential: Boolean(data.isConfidential),
      complaint_id: data.complaintId ?? null,
    },
  ]).select().single();

  if (error) {
    await out?.undo();
    if (data.complaintId && error.code === "23514") return refuse("Cette réclamation a changé entre-temps. Rouvrez-la.");
    return failed("create rapid reclamation", error);
  }

  await notifyRequestWaiting(inserted.id);
  await record("request.create", inserted.id, { room_id: data.roomId, department: targetDepartment, category: problem.category, other_problem: problem.other_problem, priority: data.priority || "STANDARD", ...(data.complaintId && { complaint_id: data.complaintId }) });
  await out?.announce();
  revalidateApp();
  return ok(inserted);
}

/**
 * « Défaut constaté »: someone of housekeeping (requests.report) reports a fault found in
 * a room to the service technique, in their own name. It waits « À prendre » there, like
 * any new request. The database allows nothing else with this right.
 */
export async function reportFault(data: { roomNumber: string; category: string; otherProblem?: string | null; description: string; priority: string; outOfService?: boolean }) {
  const denied = (await deny("requests.report")) ?? (data.outOfService ? await deny("rooms.service") : null);
  if (denied) return denied;
  const reporterId = await getOwnStaffId();
  if (reporterId === null) return NOT_ALLOWED;
  if (!(PRIORITIES as readonly string[]).includes(data.priority)) return refuse("Priorité non valide.");
  const supabase = await db();
  const number = data.roomNumber.trim();
  if (!number) return refuse("Saisissez un numéro de chambre.");
  const { data: room, error: roomError } = await supabase.from("rooms").select("id, room_number").eq("room_number", number).maybeSingle();
  if (roomError) return failed("find room", roomError);
  if (!room) return refuse(`Aucune chambre n° ${number}.`);
  const problem = await checkProblem(supabase, { department: FAULT_SERVICE, category: data.category, otherProblem: data.otherProblem });
  if (!problem.ok) return refuse(problem.error);
  const out = data.outOfService ? await takeRoomOut(supabase, room.id, problem) : null;
  if (out?.error) return failed("put room out of service", out.error);

  const { data: inserted, error } = await supabase
    .from("reclamations")
    .insert({
      room_id: room.id,
      created_by_staff_id: reporterId,
      assigned_staff_id: null,
      department: FAULT_SERVICE,
      category: problem.category,
      other_problem: problem.other_problem,
      description: data.description.trim(),
      priority: data.priority,
      status: "OPEN",
    })
    .select("id")
    .single();
  if (error) {
    await out?.undo();
    return failed("report fault", error);
  }

  await notifyRequestWaiting(inserted.id);
  await record("request.report", inserted.id, { room_id: room.id, department: FAULT_SERVICE, category: problem.category, other_problem: problem.other_problem, priority: data.priority });
  await out?.announce();
  revalidateApp();
  return ok({ id: inserted.id as number, roomNumber: room.room_number as string, outOfService: data.outOfService === true });
}

/** A réclamation noted from a guest review (reviews.report). The room only when the review says it. */
export async function createReviewRequest(data: { roomNumber: string; department: string; category: string; otherProblem?: string | null; description: string }) {
  const denied = await deny("reviews.report");
  if (denied) return denied;
  const reporterId = await getOwnStaffId();
  if (reporterId === null) return NOT_ALLOWED;
  if (requestKind(data.department) !== "complaint") return refuse("Choisissez le service qui suit la réclamation.");
  const supabase = await db();
  const number = data.roomNumber.trim();
  const { data: room, error: roomError } = number ? await supabase.from("rooms").select("id").eq("room_number", number).maybeSingle() : { data: null, error: null };
  if (roomError) return failed("find room", roomError);
  if (number && !room) return refuse(`Aucune chambre n° ${number}.`);
  const problem = await checkProblem(supabase, data);
  if (!problem.ok) return refuse(problem.error);

  const { data: inserted, error } = await supabase
    .from("reclamations")
    .insert({
      room_id: room?.id ?? null,
      source: "review",
      created_by_staff_id: reporterId,
      department: data.department,
      category: problem.category,
      other_problem: problem.other_problem,
      description: data.description.trim(),
      priority: "STANDARD",
      status: "OPEN",
    })
    .select("id")
    .single();
  if (error) return failed("create review request", error);

  await notifyRequestWaiting(inserted.id);
  await record("request.review", inserted.id, { room_id: room?.id ?? null, department: data.department, category: problem.category, other_problem: problem.other_problem, priority: "STANDARD" });
  revalidateApp();
  return ok();
}

/**
 * Requirement: Reception can manually add old/historical reclamations to each room.
 */
export async function createHistoricalReclamation(data: {
  roomId: number;
  department: string;
  category: string;
  /** The words with « Autre ». */
  otherProblem?: string | null;
  description: string;
  status: "OPEN" | "ACKNOWLEDGED" | "IN_PROGRESS" | "RESOLVED";
  createdAt: string;
  resolvedAt?: string | null;
  isConfidential?: boolean;
}) {
  const denied = await deny("requests.create");
  if (denied) return denied;
  const supabase = await db();
  const problem = await checkProblem(supabase, data);
  if (!problem.ok) return refuse(problem.error);

  // form values are hotel wall-clock times ("YYYY-MM-DDTHH:mm"); the server runs in UTC
  const createdAt = data.createdAt ? hotelWallTimeToISO(data.createdAt) : new Date().toISOString();
  const newRecord = {
    room_id: data.roomId,
    department: data.department,
    category: problem.category,
    other_problem: problem.other_problem,
    description: data.description,
    status: data.status,
    created_at: createdAt,
    resolved_at: data.resolvedAt ? hotelWallTimeToISO(data.resolvedAt) : data.status === "RESOLVED" ? createdAt : null,
    is_confidential: Boolean(data.isConfidential),
  };

  const { data: inserted, error } = await supabase.from("reclamations").insert([newRecord]).select().single();

  if (error) {
    return failed("create historical reclamation", error);
  }

  await record("request.create_past", inserted?.id, { room_id: data.roomId, department: data.department, category: problem.category, other_problem: problem.other_problem, status: data.status });
  revalidateApp();
  return ok(inserted || newRecord);
}

/** What a room change saw of the room: refused if the room no longer matches (lib/server/clash.ts). */
type RoomSeen = Partial<Pick<HotelRoom, "is_occupied" | "cleaning_status" | "adult_count" | "child_count">>;
const CLEANING_STATES: readonly HotelRoom["cleaning_status"][] = ["DIRTY", "CLEANING", "INSPECTING", "CLEAN"];
const isCount = (n: unknown) => Number.isSafeInteger(n) && (n as number) >= 0;

/**
 * Arrival or departure. `seen`: the room's occupancy and cleaning state on screen; a room
 * changed since (someone else checked the guest out, housekeeping moved on) is not touched.
 */
export async function updateRoomStayState(roomId: number, stayState: "OCCUPIED" | "VACANT_DIRTY", seen: Pick<HotelRoom, "is_occupied" | "cleaning_status">) {
  const denied = await deny("rooms.stay");
  if (denied) return denied;
  if (stayState !== "OCCUPIED" && stayState !== "VACANT_DIRTY") return refuse("Statut de séjour non valide.");
  if (typeof seen?.is_occupied !== "boolean" || !CLEANING_STATES.includes(seen.cleaning_status)) return refuse("Statut de séjour non valide.");
  // an arrival is for a free room, a departure for an occupied one (as seen; changed since: roomClash)
  if (stayState !== nextStay(seen)) return refuse(seen.is_occupied ? "La chambre est déjà occupée." : "La chambre est déjà libre.");
  const supabase = await db();

  // a departure leaves the room to clean
  const updateData = stayState === "OCCUPIED" ? { is_occupied: true } : { is_occupied: false, cleaning_status: "DIRTY" as const };
  const { data, error } = await stillAs(supabase.from("rooms").update(updateData).eq("id", roomId), { is_occupied: seen.is_occupied, cleaning_status: seen.cleaning_status } satisfies RoomSeen).select("id");
  if (error?.code === "23514") return refuse("Cette chambre est hors service : elle ne reçoit pas de client.");
  if (error) return failed("update stay state", error);
  if (!data?.length) return roomClash(supabase, roomId);

  await record("room.stay", roomId, { state: stayState });
  revalidateApp();
  return ok();
}

/** « Remettre en service »: the room can be given to a client again. `since`: when it went out, as shown. */
export async function returnRoomToService(roomId: number, since: string) {
  const denied = await deny("rooms.service");
  if (denied) return denied;
  if (typeof since !== "string" || Number.isNaN(Date.parse(since))) return refuse("Chambre non valide.");
  const supabase = await db();
  const { data, error } = await stillAs(supabase.from("rooms").update({ out_of_service_at: null, out_of_service_reason: null }).eq("id", roomId), { out_of_service_at: since }).select("id");
  if (error) return failed("return room to service", error);
  if (!data?.length) return roomClash(supabase, roomId);

  await notifyRoomService(roomId, null);
  await record("room.back", roomId);
  revalidateApp();
  return ok();
}

// =====================================================================
// MAINTENANCE ACTIONS
// =====================================================================

/** Takes an open request in charge. Refused once someone else took, resolved or deleted it. */
export async function acknowledgeReclamation(reclamationId: number, staffId?: number) {
  const denied = await deny("requests.acknowledge");
  if (denied) return denied;
  const supabase = await db();
  const ownStaffId = await getOwnStaffId();
  // what « Annuler » puts back (app/bulk-actions.ts undoRequestStatus)
  const { data: before } = await supabase.from("reclamations").select(REQUEST_STATUS_COLUMNS).eq("id", reclamationId).maybeSingle();

  const { data, error } = await supabase
    .from("reclamations")
    .update({
      status: "IN_PROGRESS",
      acknowledged_at: new Date().toISOString(),
      acknowledged_by_staff_id: ownStaffId,
      assigned_staff_id: staffId || undefined,
    })
    .eq("id", reclamationId)
    .eq("status", "OPEN")
    .select("id");

  if (error) {
    return failed("acknowledge reclamation", error);
  }
  if (!data?.length) return requestClash(supabase, reclamationId);

  await notifyRequestAssigned(reclamationId, staffId);
  await record("request.acknowledge", reclamationId, staffId ? { assigned_staff_id: staffId } : {});
  revalidateApp();
  return ok({ before: before as RequestStatusFields | null });
}

/** Marks a ticket resolved, with a note on what was done (refused if it already is, or was deleted). The guest's original description is kept as it is. */
export async function resolveReclamation(reclamationId: number, note: string) {
  const denied = await deny("requests.resolve");
  if (denied) return denied;
  const resolution_note = cleanResolutionNote(note);
  if (!resolution_note) return refuse(NOTE_NEEDED);
  const supabase = await db();
  const { data: before } = await supabase.from("reclamations").select(REQUEST_STATUS_COLUMNS).eq("id", reclamationId).maybeSingle();

  const { data, error } = await supabase
    .from("reclamations")
    .update({ status: "RESOLVED", resolved_at: new Date().toISOString(), resolved_by_staff_id: await getOwnStaffId(), resolution_note })
    .eq("id", reclamationId)
    .neq("status", "RESOLVED")
    .select("id");

  if (error) {
    return failed("resolve reclamation", error);
  }
  if (!data?.length) return requestClash(supabase, reclamationId);

  await notifyRequestResolved(reclamationId);
  await record("request.resolve", reclamationId, { note: resolution_note });
  revalidateApp();
  return ok({ before: before as RequestStatusFields | null });
}

/**
 * « Rouvrir »: a request resolved less than REOPEN_DAYS ago whose problem came back. It
 * goes back to « À prendre » with nobody on it; the service and whoever had it are told.
 * For whoever may resolve requests (reception, direction) and the head of its service.
 */
export async function reopenRequest(reclamationId: number) {
  const session = await getSession();
  if (!session || session.mustChangePassword) return NOT_ALLOWED;
  const supabase = await db();
  const { data: ticket, error: readError } = await supabase.from("reclamations").select(`department, ${REQUEST_STATUS_COLUMNS}`).eq("id", reclamationId).maybeSingle();
  if (readError) return failed("read request", readError);
  if (!ticket) return requestClash(supabase, reclamationId);

  const me = await getOwnStaff();
  const workspace = workspaceForDepartment(ticket.department);
  const headOfService = Boolean(me?.isSupervisor && me.department === ticket.department && workspace && can(session.rights, workspace.capability));
  if (!can(session.rights, "requests.resolve") && !headOfService) return NOT_ALLOWED;
  if (ticket.status !== "RESOLVED") return requestClash(supabase, reclamationId);
  if (!reopenable(ticket)) return refuse(`Résolue il y a plus de ${REOPEN_DAYS} jours : créez une nouvelle requête.`);

  const { data: reopened, error } = await supabase
    .from("reclamations")
    .update({
      status: "OPEN",
      assigned_staff_id: null,
      acknowledged_at: null,
      acknowledged_by_staff_id: null,
      resolved_at: null,
      resolved_by_staff_id: null,
      resolution_note: null,
      reopened_at: new Date().toISOString(),
      reopened_by_staff_id: me?.id ?? null,
    })
    .eq("id", reclamationId)
    .eq("status", "RESOLVED")
    .select("id");
  if (error) return failed("reopen request", error);
  if (!reopened?.length) return requestClash(supabase, reclamationId);

  await notifyRequestReopened(reclamationId, ticket.assigned_staff_id ?? null);
  await record("request.reopen", reclamationId, { resolved_at: ticket.resolved_at, resolved_by_staff_id: ticket.resolved_by_staff_id, assigned_staff_id: ticket.assigned_staff_id });
  revalidateApp();
  return ok();
}

const PRIORITIES = ["STANDARD", "HIGH", "EMERGENCY"] as const;

/** Edits a request's subject, priority, details and assignee. Status changes stay with
 *  acknowledge / resolve, so the timeline (acknowledged_at, resolved_at) stays right.
 *  `seen`: those fields as the editor loaded them; refused if any changed since. */
export async function updateReclamation(
  reclamationId: number,
  data: { department: string; category: string; otherProblem?: string | null; priority: string; description: string; assignedStaffId: number | null },
  seen: RequestSeen
) {
  const denied = await deny("requests.edit");
  if (denied) return denied;
  if (!data.department.trim() || !data.category.trim()) return { success: false as const, error: "Service et problème sont obligatoires." };
  if (!(PRIORITIES as readonly string[]).includes(data.priority)) return { success: false as const, error: "Priorité non valide." };
  if (!isRequestSeen(seen)) return refuse("Requête non valide.");
  const supabase = await db();
  const problem = await checkProblem(supabase, data, { department: seen.department, category: seen.category });
  if (!problem.ok) return refuse(problem.error);

  const { data: saved, error } = await stillAs(
    supabase
      .from("reclamations")
      .update({
        department: data.department,
        category: problem.category,
        other_problem: problem.other_problem,
        priority: data.priority,
        description: data.description.trim(),
        assigned_staff_id: data.assignedStaffId,
      })
      .eq("id", reclamationId),
    seen
  ).select("id");
  if (error) return failed("update reclamation", error);
  if (!saved?.length) return requestClash(supabase, reclamationId);

  if (data.assignedStaffId !== seen.assigned_staff_id) await notifyRequestAssigned(reclamationId, data.assignedStaffId);
  await record("request.edit", reclamationId, { department: data.department, category: problem.category, other_problem: problem.other_problem, priority: data.priority, assigned_staff_id: data.assignedStaffId });
  revalidateApp();
  return ok();
}

/** Deletes a request for good (entered by mistake, duplicate). `seen`: as on screen; a request changed since is kept. */
export async function deleteReclamation(reclamationId: number, seen: RequestSeen) {
  const denied = await deny("requests.delete");
  if (denied) return denied;
  if (!isRequestSeen(seen)) return refuse("Requête non valide.");
  const supabase = await db();
  const { data, error } = await stillAs(supabase.from("reclamations").delete().eq("id", reclamationId), seen).select("id");
  if (error) return failed("delete reclamation", error);
  if (!data?.length) return requestClash(supabase, reclamationId);

  await record("request.delete", reclamationId);
  revalidateApp();
  return ok();
}

// =====================================================================
// GOUVERNANTE (HOUSEKEEPING) ACTIONS
// =====================================================================

/** A room's next cleaning state. `seen`: its state on screen; refused if it moved on since. */
export async function cycleRoomCleaning(roomId: number, nextStatus: HotelRoom["cleaning_status"], seen: HotelRoom["cleaning_status"]) {
  const denied = await deny("rooms.cleaning");
  if (denied) return denied;
  if (!CLEANING_STATES.includes(nextStatus) || !CLEANING_STATES.includes(seen)) return refuse("État de ménage non valide.");
  const supabase = await db();

  const { data, error } = await supabase.from("rooms").update({ cleaning_status: nextStatus }).eq("id", roomId).eq("cleaning_status", seen).select("id");

  if (error) {
    return failed("update cleaning status", error);
  }
  if (!data?.length) return roomClash(supabase, roomId);

  await record("room.cleaning", roomId, { status: nextStatus });
  revalidateApp();
  return ok();
}

/** Guests in a room. `seen`: the counts on screen; refused if someone changed them since. */
export async function updateRoomHeadcount(roomId: number, adultCount: number, childCount: number, seen: { adult_count: number | null; child_count: number | null }) {
  const denied = await deny("rooms.headcount");
  if (denied) return denied;
  if (!isCount(adultCount) || !isCount(childCount)) return refuse("Nombre de clients non valide.");
  if (!(seen?.adult_count === null || isCount(seen?.adult_count)) || !(seen?.child_count === null || isCount(seen?.child_count))) return refuse("Nombre de clients non valide.");
  const supabase = await db();

  const { data, error } = await stillAs(
    supabase.from("rooms").update({ adult_count: adultCount, child_count: childCount }).eq("id", roomId),
    { adult_count: seen.adult_count, child_count: seen.child_count }
  ).select("id");

  if (error) {
    return failed("update guest headcount", error);
  }
  if (!data?.length) return roomClash(supabase, roomId);

  await record("room.headcount", roomId, { adults: adultCount, children: childCount });
  revalidateApp();
  return ok();
}

// =====================================================================
// HR (RH) ACTIONS
// =====================================================================

export async function toggleStaffShift(staffId: number, currentShift: string) {
  const denied = await deny("staff.manage");
  if (denied) return denied;
  const supabase = await db();

  const nextShift = currentShift === "ON_SHIFT" ? "OFF_SHIFT" : "ON_SHIFT";
  const isPresent = nextShift === "ON_SHIFT";

  const { error } = await supabase
    .from("staff")
    .update({
      shift_status: nextShift,
      is_present: isPresent,
      last_clock_in: isPresent ? new Date().toISOString() : undefined,
    })
    .eq("id", staffId);

  if (error) {
    return failed("toggle staff shift", error);
  }

  await record("staff.shift", staffId, { shift: nextShift });
  revalidateApp();
  return ok();
}

const OPEN_TICKET_STATUSES = ["OPEN", "ACKNOWLEDGED", "IN_PROGRESS"];
const SHIFT_STATUSES = ["ON_SHIFT", "OFF_SHIFT", "ON_BREAK"] as const;
type ShiftStatus = (typeof SHIFT_STATUSES)[number];

/**
 * Marks a staff member absent. Their open requests go back to their service, with
 * nobody on them, for a colleague to take or a team lead to hand out; the service is
 * told. Returns what changed, so the HR screen can offer an undo.
 */
export async function markStaffAbsent(staffId: number) {
  const denied = await deny("staff.manage");
  if (denied) return denied;
  const supabase = await db();

  const { data: member, error: readError } = await supabase
    .from("staff")
    .select("department, shift_status, is_present")
    .eq("id", staffId)
    .single();
  if (readError || !member) return failed("read staff member", readError ?? { message: "Employé introuvable" });

  const { error: absentError } = await supabase.from("staff").update({ shift_status: "OFF_SHIFT", is_present: false }).eq("id", staffId);
  if (absentError) return failed("mark staff absent", absentError);

  const { data: released, error: releaseError } = await supabase
    .from("reclamations")
    .update({ assigned_staff_id: null })
    .eq("assigned_staff_id", staffId)
    .in("status", OPEN_TICKET_STATUSES)
    .select("id");
  if (releaseError) return failed("release open requests", releaseError);
  const releasedTicketIds = (released ?? []).map((t) => t.id as number);

  await notifyRequestsReleased(member.department, releasedTicketIds.length);
  await record("staff.absent", staffId, { released_requests: releasedTicketIds.length });
  revalidateApp();
  return ok({
    previousShift: member.shift_status as ShiftStatus,
    previousPresent: Boolean(member.is_present),
    releasedTicketIds,
  });
}

/**
 * Undo of markStaffAbsent: restores the previous shift status and gives back the
 * released requests that are still open and that nobody has taken since.
 */
export async function undoStaffAbsence(staffId: number, previous: { shift: string; present: boolean }, releasedTicketIds: number[]) {
  const denied = await deny("staff.manage");
  if (denied) return denied;
  const supabase = await db();
  const shift: ShiftStatus = (SHIFT_STATUSES as readonly string[]).includes(previous.shift) ? (previous.shift as ShiftStatus) : "OFF_SHIFT";

  const { error } = await supabase.from("staff").update({ shift_status: shift, is_present: previous.present }).eq("id", staffId);
  if (error) return failed("restore staff status", error);

  let returned = 0;
  if (releasedTicketIds.length) {
    const { data: back, error: backError } = await supabase
      .from("reclamations")
      .update({ assigned_staff_id: staffId })
      .in("id", releasedTicketIds)
      .is("assigned_staff_id", null)
      .in("status", OPEN_TICKET_STATUSES)
      .select("id");
    if (backError) return failed("return released requests", backError);
    returned = back?.length ?? 0;
  }

  await record("staff.absent_undo", staffId, { returned_requests: returned });
  revalidateApp();
  return ok({ returned });
}

/** The chef of a service other than `except`: whom a new one replaces (database trigger staff_one_chef). */
async function chefName(admin: Db, department: string, except?: number): Promise<string | null> {
  let chef = admin.from("staff").select("full_name").eq("department", department).eq("is_supervisor", true);
  if (except !== undefined) chef = chef.neq("id", except);
  const { data } = await chef.maybeSingle();
  return data?.full_name ?? null;
}

export async function createStaffMember(data: {
  full_name: string;
  role: string;
  department: string;
  phone_number?: string;
  /** Chef de service: plans their service. */
  is_supervisor?: boolean;
  skill_tags?: string[];
  shift_status?: "ON_SHIFT" | "OFF_SHIFT" | "ON_BREAK";
}) {
  const denied = await deny("staff.manage");
  if (denied) return denied;
  const job = await offeredJob(await db(), data.role, data.department);
  if ("refusal" in job) return refuse(job.refusal);
  // A person is added with their own account and the access of their fonction
  // (« Configuration »). Only an administrator makes an administrator.
  const role = job.access;
  if (role === "admin" && (await getSession())?.role !== "admin") return refuse(ADMIN_ONLY);
  const replacedChef = data.is_supervisor ? await chefName(createAdminClient(), data.department) : null;
  const created = await createPerson(createAdminClient(), {
    fullName: data.full_name,
    department: data.department,
    job: data.role,
    role,
    isSupervisor: data.is_supervisor === true,
    phone: data.phone_number,
    skillTags: data.skill_tags,
    onShift: data.shift_status === "ON_SHIFT",
  });
  if (!created.ok) return created.message ? failed("create staff member", { message: created.message }) : refuse(created.error);

  await notify(await staffWithRole("it"), { kind: "account.created", title: "Nouvelle personne ajoutée", body: `${created.row.full_name} (${created.row.username})`, link: "/admin/accounts" });
  await record("staff.create", created.row.id, { full_name: created.row.full_name, department: data.department, role: data.role, username: created.row.username, access_role: role, ...(data.is_supervisor ? { chef: true } : {}), ...(replacedChef ? { replaced_chef: replacedChef } : {}) });
  revalidateApp();
  return ok({ id: created.row.id, fullName: created.row.full_name, username: created.row.username, temporaryPassword: created.temporaryPassword, expiresAt: created.expiresAt });
}

/**
 * What a change to an employee's record saw of it (lib/server/clash.ts): what the
 * Personnel list and form show. An edit, a removal or an anonymisation applies only to
 * the record as seen: another HR change in the meantime is never overwritten or erased.
 */
export type StaffSeen = { full_name: string; role: string; department: string; phone_number: string | null; is_supervisor: boolean };

/** Checks a StaffSeen sent by a client (shape only; the database compares the values). */
function isStaffSeen(v: unknown): v is StaffSeen {
  if (typeof v !== "object" || v === null) return false;
  const s = v as Record<string, unknown>;
  const text = (x: unknown) => typeof x === "string";
  return text(s.full_name) && text(s.role) && text(s.department) && (s.phone_number === null || text(s.phone_number)) && typeof s.is_supervisor === "boolean" && Object.keys(s).length === 5;
}

/** The record still holds what the screen showed (a read, before steps the database cannot undo; the write checks again). */
const stillSeen = (row: Record<string, unknown>, seen: StaffSeen) => (Object.keys(seen) as (keyof StaffSeen)[]).every((k) => (row[k] ?? null) === seen[k]);

/** Why a write to an employee's record touched nothing: removed, or changed since. */
const staffClash = (supabase: Db, staffId: number, seen: StaffSeen) => clash(supabase, "staff", { id: staffId }, `La fiche de ${seen.full_name}`, true);

/** `seen`: the record as the form loaded it; refused if any of it changed since. */
export async function updateStaffMember(
  staffId: number,
  data: {
    full_name?: string;
    role?: string;
    department?: string;
    phone_number?: string;
    skill_tags?: string[];
    shift_status?: "ON_SHIFT" | "OFF_SHIFT" | "ON_BREAK";
    /** Chef de service: plans their service. */
    is_supervisor?: boolean;
  },
  seen: StaffSeen
) {
  const denied = await deny("staff.manage");
  if (denied) return denied;
  if (!isStaffSeen(seen)) return refuse("Fiche non valide.");
  const supabase = await db();
  const admin = createAdminClient();
  const session = await getSession();
  const { data: current } = await admin.from("staff").select("role, department, user_id, app_role").eq("id", staffId).maybeSingle();
  if (!session) return refuse("Employé introuvable.");
  if (!current) return staffClash(supabase, staffId, seen);
  if (current.app_role === "admin" && session.role !== "admin") return refuse(ADMIN_ONLY);

  // A new fonction or service: the fonction must be one of that service, and it brings
  // its access (« Configuration »). The same fonction kept: the access is left as it is
  // (Comptes may have given another). Compared with what was seen: the write below
  // applies only if the record still has it.
  const role = data.role ?? seen.role;
  const department = data.department ?? seen.department;
  let access: Role | null = null;
  if (role !== seen.role || department !== seen.department) {
    const job = await offeredJob(supabase, role, department);
    if ("refusal" in job) return refuse(job.refusal);
    if (role !== seen.role) access = job.access;
  }
  if (access === "admin" && session.role !== "admin") return refuse(ADMIN_ONLY);
  if (access && current.app_role === "admin" && access !== "admin" && (await otherActiveAdmins(admin, current.user_id)) === 0) {
    return refuse("Il doit toujours rester au moins un administrateur actif.");
  }

  const updatePayload: Record<string, unknown> = {};
  if (data.full_name !== undefined) updatePayload.full_name = data.full_name;
  if (data.role !== undefined) updatePayload.role = data.role;
  if (data.department !== undefined) updatePayload.department = data.department;
  if (data.phone_number !== undefined) updatePayload.phone_number = data.phone_number;
  if (data.skill_tags !== undefined) updatePayload.skill_tags = data.skill_tags;
  if (data.shift_status !== undefined) {
    updatePayload.shift_status = data.shift_status;
    updatePayload.is_present = data.shift_status === "ON_SHIFT";
  }

  // the decision: written only if the record is still as seen (chef de service included,
  // though the server writes it below); the steps after complete this same save
  const { data: saved, error } = await stillAs(supabase.from("staff").update(updatePayload).eq("id", staffId), seen).select("id");

  if (error) {
    return failed("update staff member", error);
  }
  if (!saved?.length) return staffClash(supabase, staffId, seen);

  // The access follows the new fonction: the row and the signed session. Like the
  // sign-in fields, only the server writes it.
  const accessChanged = access !== null && access !== current.app_role;
  if (accessChanged) {
    const { error: accessError } = await admin.from("staff").update({ app_role: access }).eq("id", staffId);
    if (accessError) return failed("set the fonction's access", accessError);
    if (current.user_id) {
      const metaError = await setAppMetadata(admin, current.user_id, { role: access });
      if (metaError) return failed("set the fonction's access on the session", metaError);
    }
  }

  // chef de service decides what the person may do, like the sign-in fields: only the
  // server writes it (the column is not granted to signed-in roles)
  let chefChanged = false;
  let replacedChef: string | null = null;
  // moved to another service: the database already ended the role in the old one
  const wasChef = seen.is_supervisor && department === seen.department;
  if (data.is_supervisor !== undefined && data.is_supervisor !== wasChef) {
    if (data.is_supervisor) replacedChef = await chefName(admin, department, staffId);
    const { error: chefError } = await admin.from("staff").update({ is_supervisor: data.is_supervisor }).eq("id", staffId).eq("is_supervisor", wasChef);
    if (chefError) return failed("set chef de service", chefError);
    chefChanged = true;
  }

  // The session shows the employee's name: keep the sign-in's copy the same.
  if (data.full_name !== undefined) {
    const { data: person } = await supabase.from("staff").select("user_id").eq("id", staffId).maybeSingle();
    if (person?.user_id) {
      const { error: nameError } = await admin.auth.admin.updateUserById(person.user_id, { user_metadata: { display_name: data.full_name } });
      if (nameError) console.error("Failed to update the account's display name:", nameError);
    }
  }
  await record("staff.edit", staffId, { fields: Object.keys(updatePayload), ...(chefChanged || wasChef !== seen.is_supervisor ? { chef: data.is_supervisor ?? false } : {}), ...(replacedChef ? { replaced_chef: replacedChef } : {}), ...(accessChanged ? { access_role: access, previous_access_role: current.app_role } : {}) });
  revalidateApp();
  return ok();
}

/** `seen`: the record as listed; a record changed since is kept. */
export async function deleteStaffMember(staffId: number, seen: StaffSeen) {
  const denied = await deny("staff.manage");
  if (denied) return denied;
  if (!isStaffSeen(seen)) return refuse("Fiche non valide.");
  const supabase = await db();

  const session = await getSession();
  const admin = createAdminClient();
  const { data: leaving } = await admin.from("staff").select("full_name, role, department, phone_number, is_supervisor, user_id, username, app_role").eq("id", staffId).maybeSingle();
  if (!session) return refuse("Employé introuvable.");
  // checked before the sign-in goes: that cannot be undone if the delete is then refused
  if (!leaving || !stillSeen(leaving, seen)) return staffClash(supabase, staffId, seen);
  // the person leaves with their account
  const problem = await removalProblem(admin, leaving, session);
  if (problem) return refuse(problem);
  const signInError = await removeSignIn(admin, leaving.user_id);
  if (signInError) return failed("remove sign-in", signInError);

  // Requests keep their history: their links to the person are emptied by the database
  // itself (every foreign key to staff from reclamations is ON DELETE SET NULL), in
  // this same delete, so nothing changes unless the delete applies.
  const { data: deleted, error } = await stillAs(supabase.from("staff").delete().eq("id", staffId), seen).select("id");

  if (error) {
    return failed("delete staff member", error);
  }
  // changed in the instant since the check above: the record stays, without its sign-in
  if (!deleted?.length) return staffClash(supabase, staffId, seen);


  await record("staff.delete", staffId, { full_name: leaving.full_name, department: leaving.department, username: leaving.username });
  revalidateApp();
  return ok();
}

/** The chef(s) of a service, told what HR decided about someone they added. */
async function tellChef(department: string, title: string, body: string) {
  const { data, error } = await createAdminClient().from("staff").select("id").eq("department", department).eq("is_supervisor", true).eq("is_active", true);
  if (error) console.error("Failed to read the chef of the service:", error);
  await notify((data ?? []).map((s) => s.id as number), { kind: "account.decided", title, body, link: `${workspaceForDepartment(department)?.path ?? ""}/accounts` });
}

const ALREADY_DECIDED = "Cette demande a déjà été traitée.";

/** « Accepter »: opens the account of a person added by their chef. */
export async function approveStaffMember(staffId: number) {
  const denied = await deny("staff.manage");
  if (denied) return denied;
  const approved = await approvePerson(createAdminClient(), staffId);
  if ("error" in approved) return failed("approve staff member", approved.error);
  const { row } = approved;
  if (!row) return stale(ALREADY_DECIDED);
  await tellChef(row.department, "Compte validé par les RH", `${row.full_name} peut se connecter.`);
  await notify(await staffWithRole("it"), { kind: "account.created", title: "Nouvelle personne ajoutée", body: `${row.full_name} (${row.username})`, link: "/admin/accounts" });
  await record("staff.approve", row.id, { full_name: row.full_name, department: row.department, role: row.role, username: row.username });
  revalidateApp();
  return ok();
}

/** « Refuser »: the person and their account, never opened, are removed. */
export async function refuseStaffMember(staffId: number) {
  const denied = await deny("staff.manage");
  if (denied) return denied;
  const admin = createAdminClient();
  const { data: row, error } = await admin.from("staff").delete().eq("id", staffId).not("approval_requested_at", "is", null).select("id, user_id, full_name, department, role, username").maybeSingle();
  if (error) return failed("refuse staff member", error);
  if (!row) return stale(ALREADY_DECIDED);
  // a sign-in left without its record opens nothing: it is closed, and has no employee
  const signInError = await removeSignIn(admin, row.user_id);
  if (signInError) console.error("Failed to remove a refused sign-in:", signInError);
  await tellChef(row.department, "Compte refusé par les RH", `${row.full_name} n’a pas été ajouté(e).`);
  await record("staff.refuse", row.id, { full_name: row.full_name, department: row.department, role: row.role, username: row.username });
  revalidateApp();
  return ok();
}

// =====================================================================
// DATA PRIVACY & COMPLIANCE ACTIONS (GDPR / RIGHT TO BE FORGOTTEN)
// =====================================================================

/** `seen`: the record as shown; a record changed since is kept as it is. */
export async function anonymizeStaffRecord(staffId: number, seen: StaffSeen) {
  const denied = await deny("staff.manage");
  if (denied) return denied;
  if (!isStaffSeen(seen)) return refuse("Fiche non valide.");
  const supabase = await db();

  // A former employee: the record stays for the history of requests, without a name
  // and without an account.
  const session = await getSession();
  const admin = createAdminClient();
  const { data: leaving } = await admin.from("staff").select("full_name, role, department, phone_number, is_supervisor, user_id, app_role").eq("id", staffId).maybeSingle();
  if (!session) return refuse("Employé introuvable.");
  // checked before the sign-in goes: that cannot be undone if the change is then refused
  if (!leaving || !stillSeen(leaving, seen)) return staffClash(supabase, staffId, seen);
  const problem = await removalProblem(admin, leaving, session);
  if (problem) return refuse(problem);
  const signInError = await removeSignIn(admin, leaving.user_id);
  if (signInError) return failed("remove sign-in", signInError);

  // the decision: anonymised only if the record is still as seen; the sign-in fields
  // are cleared after, as part of this same change
  const { data: saved, error } = await stillAs(
    supabase
      .from("staff")
      .update({
        full_name: "Ancien collaborateur",
        phone_number: null,
        skill_tags: [],
        shift_status: "OFF_SHIFT",
        is_present: false,
      })
      .eq("id", staffId),
    seen
  ).select("id");

  if (error) {
    return failed("anonymize staff record", error);
  }
  // changed in the instant since the check above: the record stays, without its sign-in
  if (!saved?.length) return staffClash(supabase, staffId, seen);
  const { error: clearError } = await admin.from("staff").update({ username: null, app_role: null, is_supervisor: false }).eq("id", staffId);
  if (clearError) return failed("clear sign-in fields", clearError);

  await record("staff.anonymize", staffId);
  revalidateApp();
  return ok();
}

