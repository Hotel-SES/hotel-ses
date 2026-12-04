"use server";

import { hotelWallTimeToISO } from "@/lib/datetime";
import { db, failed, jobRefusal, ok, record, refuse, revalidateApp, type Db } from "@/lib/server/actions-kit";
import { deny, getOwnStaffId, getSession } from "@/lib/server/session";
import { createAdminClient } from "@/utils/supabase/admin";
import { defaultAccessRole } from "@/lib/accounts";
import { workspaceForDepartment } from "@/lib/workspaces";
import { createPerson, removalProblem, removeSignIn } from "@/lib/server/people";
import { notify, notifyRequestAssigned, notifyRequestResolved, staffWithRole } from "@/lib/server/notify";
import { OTHER_PROBLEM, labelProblem, tidyLabel } from "@/lib/problems";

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
 * The first member of a service who can take a request now: present, not absent today
 * and on shift (the database function first_available_staff; someone with no hours
 * on file counts on presence alone). Null when nobody can: the request stays unassigned.
 */
async function findAvailableStaffId(supabase: Db, department: string): Promise<number | null> {
  const { data, error } = await supabase.rpc("first_available_staff", { p_department: department });
  if (error) console.error("Failed to find an available employee:", error);
  return typeof data === "number" ? data : null;
}

/**
 * The service and problem a request may be saved with: a service that receives
 * requests (« Listes »), and an item of the list offered under it, or « Autre » with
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
    if (!data) return { ok: false, error: "Ce service ne reçoit pas de demandes." };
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
}) {
  const denied = await deny("requests.create");
  if (denied) return denied;
  const supabase = await db();
  // tickets keep the department code the form sends (the same codes as departments and staff)
  const targetDepartment = data.department;
  const problem = await checkProblem(supabase, data);
  if (!problem.ok) return refuse(problem.error);

  // The author is the employee behind the signed-in account (none when the account
  // has no linked employee). Assigned to the first member of the target service who
  // is available now; with nobody available the request stays unassigned.
  const [reporterId, assignedStaffId] = await Promise.all([getOwnStaffId(), findAvailableStaffId(supabase, targetDepartment)]);

  const { data: inserted, error } = await supabase.from("reclamations").insert([
    {
      room_id: data.roomId,
      resident_id: data.residentId || null,
      created_by_staff_id: reporterId,
      assigned_staff_id: assignedStaffId,
      department: targetDepartment,
      category: problem.category,
      other_problem: problem.other_problem,
      description: data.description,
      priority: data.priority || "STANDARD",
      status: "OPEN",
      is_confidential: Boolean(data.isConfidential),
      sla_deadline: new Date(Date.now() + 30 * 60 * 1000).toISOString(),
    },
  ]).select().single();

  if (error) {
    return failed("create rapid reclamation", error);
  }

  await notifyRequestAssigned(inserted.id, assignedStaffId, "Nouvelle demande pour vous");
  await record("request.create", inserted.id, { room_id: data.roomId, department: targetDepartment, category: problem.category, other_problem: problem.other_problem, priority: data.priority || "STANDARD", assigned_staff_id: assignedStaffId });
  revalidateApp();
  return ok(inserted);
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

export async function updateRoomStayState(
  roomId: number,
  stayState: "OCCUPIED" | "VACANT_DIRTY" | "RESERVED"
) {
  const denied = await deny("rooms.stay");
  if (denied) return denied;
  const supabase = await db();

  let updateData: { is_occupied: boolean; cleaning_status?: "DIRTY" | "CLEAN" } = {
    is_occupied: false,
  };

  if (stayState === "OCCUPIED") {
    updateData = { is_occupied: true };
  } else if (stayState === "VACANT_DIRTY") {
    // When guest checks out, room becomes vacant and marked DIRTY for housekeeping
    updateData = { is_occupied: false, cleaning_status: "DIRTY" };
  } else if (stayState === "RESERVED") {
    updateData = { is_occupied: false };
  }

  const { error } = await supabase.from("rooms").update(updateData).eq("id", roomId);

  if (error) {
    return failed("update stay state", error);
  }

  await record("room.stay", roomId, { state: stayState });
  revalidateApp();
  return ok();
}

// =====================================================================
// MAINTENANCE ACTIONS
// =====================================================================

export async function acknowledgeReclamation(reclamationId: number, staffId?: number) {
  const denied = await deny("requests.acknowledge");
  if (denied) return denied;
  const supabase = await db();
  const ownStaffId = await getOwnStaffId();

  const { error } = await supabase
    .from("reclamations")
    .update({
      status: "IN_PROGRESS",
      acknowledged_at: new Date().toISOString(),
      acknowledged_by_staff_id: ownStaffId,
      assigned_staff_id: staffId || undefined,
    })
    .eq("id", reclamationId);

  if (error) {
    return failed("acknowledge reclamation", error);
  }

  await notifyRequestAssigned(reclamationId, staffId);
  await record("request.acknowledge", reclamationId, staffId ? { assigned_staff_id: staffId } : {});
  revalidateApp();
  return ok();
}

/** Marks a ticket resolved. The guest's original description is kept as it is. */
export async function resolveReclamation(reclamationId: number) {
  const denied = await deny("requests.resolve");
  if (denied) return denied;
  const supabase = await db();

  const { error } = await supabase
    .from("reclamations")
    .update({ status: "RESOLVED", resolved_at: new Date().toISOString(), resolved_by_staff_id: await getOwnStaffId() })
    .eq("id", reclamationId);

  if (error) {
    return failed("resolve reclamation", error);
  }

  await notifyRequestResolved(reclamationId);
  await record("request.resolve", reclamationId);
  revalidateApp();
  return ok();
}

const PRIORITIES = ["STANDARD", "HIGH", "EMERGENCY"] as const;

/** Edits a request's subject, priority, details and assignee. Status changes stay with
 *  acknowledge / resolve, so the timeline (acknowledged_at, resolved_at) stays right. */
export async function updateReclamation(
  reclamationId: number,
  data: { department: string; category: string; otherProblem?: string | null; priority: string; description: string; assignedStaffId: number | null }
) {
  const denied = await deny("requests.edit");
  if (denied) return denied;
  if (!data.department.trim() || !data.category.trim()) return { success: false as const, error: "Service et problème sont obligatoires." };
  if (!(PRIORITIES as readonly string[]).includes(data.priority)) return { success: false as const, error: "Priorité non valide." };
  const supabase = await db();
  const { data: before } = await supabase.from("reclamations").select("assigned_staff_id, category, department").eq("id", reclamationId).maybeSingle();
  const problem = await checkProblem(supabase, data, { department: before?.department, category: before?.category });
  if (!problem.ok) return refuse(problem.error);

  const { error } = await supabase
    .from("reclamations")
    .update({
      department: data.department,
      category: problem.category,
      other_problem: problem.other_problem,
      priority: data.priority,
      description: data.description.trim(),
      assigned_staff_id: data.assignedStaffId,
    })
    .eq("id", reclamationId);
  if (error) return failed("update reclamation", error);

  if (data.assignedStaffId !== (before?.assigned_staff_id ?? null)) await notifyRequestAssigned(reclamationId, data.assignedStaffId);
  await record("request.edit", reclamationId, { department: data.department, category: problem.category, other_problem: problem.other_problem, priority: data.priority, assigned_staff_id: data.assignedStaffId });
  revalidateApp();
  return ok();
}

/** Deletes a request for good (entered by mistake, duplicate). */
export async function deleteReclamation(reclamationId: number) {
  const denied = await deny("requests.delete");
  if (denied) return denied;
  const supabase = await db();
  const { error } = await supabase.from("reclamations").delete().eq("id", reclamationId);
  if (error) return failed("delete reclamation", error);

  await record("request.delete", reclamationId);
  revalidateApp();
  return ok();
}

// =====================================================================
// GOUVERNANTE (HOUSEKEEPING) ACTIONS
// =====================================================================

export async function cycleRoomCleaning(
  roomId: number,
  nextStatus: "DIRTY" | "CLEANING" | "INSPECTING" | "CLEAN"
) {
  const denied = await deny("rooms.cleaning");
  if (denied) return denied;
  const supabase = await db();

  const { error } = await supabase
    .from("rooms")
    .update({ cleaning_status: nextStatus })
    .eq("id", roomId);

  if (error) {
    return failed("update cleaning status", error);
  }

  await record("room.cleaning", roomId, { status: nextStatus });
  revalidateApp();
  return ok();
}

export async function updateRoomHeadcount(roomId: number, adultCount: number, childCount: number) {
  const denied = await deny("rooms.headcount");
  if (denied) return denied;
  const supabase = await db();

  const { error } = await supabase
    .from("rooms")
    .update({
      adult_count: Math.max(0, adultCount),
      child_count: Math.max(0, childCount),
    })
    .eq("id", roomId);

  if (error) {
    return failed("update guest headcount", error);
  }

  await record("room.headcount", roomId, { adults: Math.max(0, adultCount), children: Math.max(0, childCount) });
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
 * Marks a staff member absent and hands their open requests to a present colleague of
 * the same department. Returns what changed, so the HR screen can offer an undo.
 * With nobody present in that department, the requests stay assigned and are counted.
 */
export async function markStaffAbsentAndRedistribute(staffId: number) {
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

  const substituteId = await findAvailableStaffId(supabase, member.department);
  let movedTicketIds: number[] = [];
  let unassignedCount = 0;
  if (substituteId) {
    const { data: moved, error: moveError } = await supabase
      .from("reclamations")
      .update({ assigned_staff_id: substituteId })
      .eq("assigned_staff_id", staffId)
      .in("status", OPEN_TICKET_STATUSES)
      .select("id");
    if (moveError) return failed("reassign open requests", moveError);
    movedTicketIds = (moved ?? []).map((t) => t.id as number);
  } else {
    const { count, error: countError } = await supabase
      .from("reclamations")
      .select("id", { count: "exact", head: true })
      .eq("assigned_staff_id", staffId)
      .in("status", OPEN_TICKET_STATUSES);
    if (countError) return failed("count open requests", countError);
    unassignedCount = count ?? 0;
  }

  if (substituteId && movedTicketIds.length) {
    await notify([substituteId], {
      kind: "request.assigned",
      title: movedTicketIds.length > 1 ? `${movedTicketIds.length} demandes vous sont confiées` : "Une demande vous est confiée",
      body: "Un collègue de votre service est absent.",
      link: workspaceForDepartment(member.department)?.path ?? "/requests",
    });
  }
  await record("staff.absent", staffId, { substitute_id: substituteId, moved_requests: movedTicketIds.length, left_assigned: unassignedCount });
  revalidateApp();
  return ok({
    previousShift: member.shift_status as ShiftStatus,
    previousPresent: Boolean(member.is_present),
    substituteId,
    movedTicketIds,
    unassignedCount,
  });
}

/**
 * Undo of markStaffAbsentAndRedistribute: restores the previous shift status and takes
 * back the moved requests that are still open and still with the substitute.
 */
export async function undoStaffAbsence(
  staffId: number,
  previous: { shift: string; present: boolean },
  substituteId: number | null,
  movedTicketIds: number[]
) {
  const denied = await deny("staff.manage");
  if (denied) return denied;
  const supabase = await db();
  const shift: ShiftStatus = (SHIFT_STATUSES as readonly string[]).includes(previous.shift) ? (previous.shift as ShiftStatus) : "OFF_SHIFT";

  const { error } = await supabase.from("staff").update({ shift_status: shift, is_present: previous.present }).eq("id", staffId);
  if (error) return failed("restore staff status", error);

  if (substituteId && movedTicketIds.length) {
    const { error: backError } = await supabase
      .from("reclamations")
      .update({ assigned_staff_id: staffId })
      .in("id", movedTicketIds)
      .eq("assigned_staff_id", substituteId)
      .in("status", OPEN_TICKET_STATUSES);
    if (backError) return failed("return reassigned requests", backError);
  }

  await record("staff.absent_undo", staffId, { returned_requests: movedTicketIds.length });
  revalidateApp();
  return ok();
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
  const jobProblem = await jobRefusal(await db(), data.role);
  if (jobProblem) return refuse(jobProblem);

  // A person is added with their own account. HR gives no rights beyond the service's
  // usual ones: the IT manager changes the access role afterwards if needed.
  const role = defaultAccessRole(data.department);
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
  await record("staff.create", created.row.id, { full_name: created.row.full_name, department: data.department, role: data.role, username: created.row.username, access_role: role, ...(data.is_supervisor ? { chef: true } : {}) });
  revalidateApp();
  return ok({ id: created.row.id, fullName: created.row.full_name, username: created.row.username, temporaryPassword: created.temporaryPassword, expiresAt: created.expiresAt });
}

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
  }
) {
  const denied = await deny("staff.manage");
  if (denied) return denied;
  const supabase = await db();
  if (data.role !== undefined) {
    const { data: current } = await supabase.from("staff").select("role").eq("id", staffId).maybeSingle();
    const jobProblem = await jobRefusal(supabase, data.role, current?.role);
    if (jobProblem) return refuse(jobProblem);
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

  const { error } = await supabase
    .from("staff")
    .update(updatePayload)
    .eq("id", staffId);

  if (error) {
    return failed("update staff member", error);
  }

  // chef de service decides what the person may do, like the sign-in fields: only the
  // server writes it (the column is not granted to signed-in roles)
  let chefChanged = false;
  if (data.is_supervisor !== undefined) {
    const admin = createAdminClient();
    const { data: current } = await admin.from("staff").select("is_supervisor").eq("id", staffId).maybeSingle();
    if (current && current.is_supervisor !== data.is_supervisor) {
      const { error: chefError } = await admin.from("staff").update({ is_supervisor: data.is_supervisor }).eq("id", staffId);
      if (chefError) return failed("set chef de service", chefError);
      chefChanged = true;
    }
  }

  // The session shows the employee's name: keep the sign-in's copy the same.
  if (data.full_name !== undefined) {
    const { data: person } = await supabase.from("staff").select("user_id").eq("id", staffId).maybeSingle();
    if (person?.user_id) {
      const { error: nameError } = await createAdminClient().auth.admin.updateUserById(person.user_id, { user_metadata: { display_name: data.full_name } });
      if (nameError) console.error("Failed to update the account's display name:", nameError);
    }
  }
  await record("staff.edit", staffId, { fields: Object.keys(updatePayload), ...(chefChanged ? { chef: data.is_supervisor } : {}) });
  revalidateApp();
  return ok();
}

export async function deleteStaffMember(staffId: number) {
  const denied = await deny("staff.manage");
  if (denied) return denied;
  const supabase = await db();

  const session = await getSession();
  const admin = createAdminClient();
  const { data: leaving } = await admin.from("staff").select("full_name, department, user_id, username, app_role").eq("id", staffId).maybeSingle();
  if (!leaving || !session) return refuse("Employé introuvable.");
  // the person leaves with their account
  const problem = await removalProblem(admin, leaving, session);
  if (problem) return refuse(problem);
  const signInError = await removeSignIn(admin, leaving.user_id);
  if (signInError) return failed("remove sign-in", signInError);
  // Clear references in reclamations before deleting (requests keep their history)
  const { error: assignedError } = await supabase.from("reclamations").update({ assigned_staff_id: null }).eq("assigned_staff_id", staffId);
  if (assignedError) return failed("unassign staff requests", assignedError);
  const { error: createdError } = await supabase.from("reclamations").update({ created_by_staff_id: null }).eq("created_by_staff_id", staffId);
  if (createdError) return failed("clear staff request authorship", createdError);

  const { error } = await supabase
    .from("staff")
    .delete()
    .eq("id", staffId);

  if (error) {
    return failed("delete staff member", error);
  }


  await record("staff.delete", staffId, { full_name: leaving.full_name, department: leaving.department, username: leaving.username });
  revalidateApp();
  return ok();
}

// =====================================================================
// DEPARTMENT CRUD ACTIONS
// =====================================================================

/** Stable department code from its name: « Spa & thalasso » -> "SPA_THALASSO". */
function departmentCode(name: string) {
  return name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");
}

/** Creates a department. Its code (stored on staff and requests) comes from the name and never changes. */
export async function createDepartment(data: { name: string; description?: string; head_of_department?: string }) {
  const denied = await deny("departments.manage");
  if (denied) return denied;
  const name = data.name.trim();
  const code = departmentCode(name);
  if (!code) return { success: false as const, error: "Le nom du service est obligatoire." };
  const supabase = await db();

  // Explicit check: does not rely on a unique constraint existing on departments.code.
  const { data: existing, error: existsError } = await supabase.from("departments").select("id").eq("code", code).maybeSingle();
  if (existsError) return failed("check department code", existsError);
  if (existing) return { success: false as const, error: "Un service portant ce nom existe déjà." };

  const { data: row, error } = await supabase
    .from("departments")
    .insert([
      {
        code,
        name,
        icon: "building-2",
        description: data.description?.trim() || null,
        head_of_department: data.head_of_department?.trim() || null,
      },
    ])
    .select("*")
    .single();

  // 23505 = unique violation: a department with this code already exists
  if (error?.code === "23505") return { success: false as const, error: "Un service portant ce nom existe déjà." };
  if (error) return failed("create department", error);

  await record("service.create", row.id, { name: row.name, code: row.code });
  revalidateApp();
  return ok(row);
}

export async function updateDepartment(
  departmentId: number,
  data: {
    name?: string;
    icon?: string;
    description?: string;
    head_of_department?: string;
  }
) {
  const denied = await deny("departments.manage");
  if (denied) return denied;
  const supabase = await db();

  const updatePayload: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (data.name !== undefined) updatePayload.name = data.name.trim();
  if (data.icon !== undefined) updatePayload.icon = data.icon.trim() || "building-2";
  if (data.description !== undefined) updatePayload.description = data.description.trim() || null;
  if (data.head_of_department !== undefined) updatePayload.head_of_department = data.head_of_department.trim() || null;

  const { error } = await supabase
    .from("departments")
    .update(updatePayload)
    .eq("id", departmentId);

  if (error) {
    return failed("update department", error);
  }

  await record("service.edit", departmentId, { name: data.name });
  revalidateApp();
  return ok();
}

/** Deletes a department, refused while employees are still attached to it. */
export async function deleteDepartment(departmentId: number) {
  const denied = await deny("departments.manage");
  if (denied) return denied;
  const supabase = await db();

  const { data: dept, error: readError } = await supabase.from("departments").select("code").eq("id", departmentId).single();
  if (readError || !dept) return failed("read department", readError ?? { message: "Service introuvable" });
  const { count, error: countError } = await supabase.from("staff").select("id", { count: "exact", head: true }).eq("department", dept.code);
  if (countError) return failed("count department staff", countError);
  if (count)
    return {
      success: false as const,
      error: `${count} ${count < 2 ? "employé est rattaché" : "employés sont rattachés"} à ce service : réaffectez-${count < 2 ? "le" : "les"} d’abord.`,
    };

  const { error } = await supabase
    .from("departments")
    .delete()
    .eq("id", departmentId);

  if (error) {
    return failed("delete department", error);
  }

  await record("service.delete", departmentId, { code: dept.code });
  revalidateApp();
  return ok();
}

// =====================================================================
// DATA PRIVACY & COMPLIANCE ACTIONS (GDPR / RIGHT TO BE FORGOTTEN)
// =====================================================================

export async function anonymizeStaffRecord(staffId: number) {
  const denied = await deny("staff.manage");
  if (denied) return denied;
  const supabase = await db();

  // A former employee: the record stays for the history of requests, without a name
  // and without an account.
  const session = await getSession();
  const admin = createAdminClient();
  const { data: leaving } = await admin.from("staff").select("user_id, app_role").eq("id", staffId).maybeSingle();
  if (!leaving || !session) return refuse("Employé introuvable.");
  const problem = await removalProblem(admin, leaving, session);
  if (problem) return refuse(problem);
  const signInError = await removeSignIn(admin, leaving.user_id);
  if (signInError) return failed("remove sign-in", signInError);
  const { error: clearError } = await admin.from("staff").update({ username: null, app_role: null, is_supervisor: false }).eq("id", staffId);
  if (clearError) return failed("clear sign-in fields", clearError);

  const { error } = await supabase
    .from("staff")
    .update({
      full_name: "Ancien collaborateur",
      phone_number: null,
      skill_tags: [],
      shift_status: "OFF_SHIFT",
      is_present: false,
    })
    .eq("id", staffId);

  if (error) {
    return failed("anonymize staff record", error);
  }

  await record("staff.anonymize", staffId);
  revalidateApp();
  return ok();
}

