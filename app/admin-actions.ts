"use server";

import { createHash } from "node:crypto";
import { authEmail, isValidUsername, normalizeUsername, temporaryPasswordExpiry } from "@/lib/accounts";
import { isRole, type Role } from "@/lib/roles";
import { blockRefusal, db, failed, jobRefusal, ok, record, refuse, revalidateApp } from "@/lib/server/actions-kit";
import { floorProblem, rangeNumbers, roomNumberProblem, type RoomRange } from "@/lib/rooms";
import { loadHotel } from "@/lib/server/hotel";
import { deny, getSession } from "@/lib/server/session";
import { ACCOUNT_COLUMNS, toAccount, type AccountRow } from "@/lib/server/accounts";
import { createPerson, otherActiveAdmins, temporaryPassword } from "@/lib/server/people";
import { createAdminClient } from "@/utils/supabase/admin";

/**
 * Administration: accounts (capability accounts.manage: the IT manager and the admin)
 * and the room inventory (rooms.inventory: the admin only). Every employee has one
 * account, on their own record (staff): a person is added here or in Personnel, and
 * leaves from Personnel. Accounts go through the secret-key client: creating Auth users,
 * writing app_metadata (the role inside the signed session) and the employee's sign-in
 * fields, which no signed-in role can write.
 */

// =====================================================================
// ACCOUNTS
// =====================================================================

type Admin = ReturnType<typeof createAdminClient>;

/** A new person, as the account form sends it. */
export type NewAccountInput = { fullName: string; department: string; job: string; username: string; role: Role; isSupervisor?: boolean };

/** A team lead exists only in a team role: the flag is dropped with any other. */
const leads = (role: Role, isSupervisor: boolean | undefined) => isSupervisor === true && (role === "maintenance" || role === "housekeeping");

/** The employee an account is on, or null. */
async function accountRow(admin: Admin, userId: string) {
  const { data } = await admin.from("staff").select(ACCOUNT_COLUMNS).eq("user_id", userId).maybeSingle();
  return (data as AccountRow | null) ?? null;
}

/** Writes the fields the session carries (role, username, flag) where only the server can. */
async function setAppMetadata(admin: Admin, id: string, patch: Record<string, unknown>) {
  const { data, error } = await admin.auth.admin.getUserById(id);
  if (error || !data.user) return error ?? { message: "Compte introuvable" };
  const { error: updateError } = await admin.auth.admin.updateUserById(id, { app_metadata: { ...data.user.app_metadata, ...patch } });
  return updateError;
}

/** Only an administrator touches an administrator's account, or makes someone one. */
const ADMIN_ONLY = "Seul un administrateur peut gérer le compte d’un administrateur.";

/**
 * Adds a person with their account (lib/server/people.ts): the temporary password is
 * shown once and changed at first sign-in.
 */
export async function createAccount(input: NewAccountInput) {
  const denied = await deny("accounts.manage");
  if (denied) return denied;
  const session = await getSession();
  if (!isRole(input.role)) return refuse("Rôle non valide.");
  if (input.role === "admin" && session?.role !== "admin") return refuse(ADMIN_ONLY);
  const jobProblem = await jobRefusal(await db(), input.job);
  if (jobProblem) return refuse(jobProblem);

  const created = await createPerson(createAdminClient(), {
    fullName: input.fullName,
    department: input.department,
    job: input.job,
    role: input.role,
    username: input.username,
    isSupervisor: leads(input.role, input.isSupervisor),
  });
  if (!created.ok) return created.message ? failed("create account", { message: created.message }) : refuse(created.error);

  await record("account.create", created.row.id, { username: created.row.username, role: input.role, full_name: created.row.full_name });
  revalidateApp();
  return ok({ account: toAccount(created.row, null, created.expiresAt), temporaryPassword: created.temporaryPassword, expiresAt: created.expiresAt });
}

/**
 * Changes an account's access role and, if asked, its username. Everything else in
 * the database points to the employee's number, so a new username changes only what
 * the person types to sign in. Nobody removes their own admin role or the last admin's.
 */
export async function updateAccount(id: string, input: { role: Role; username?: string; isSupervisor?: boolean }) {
  const denied = await deny("accounts.manage");
  if (denied) return denied;
  if (!isRole(input.role)) return refuse("Rôle non valide.");
  const session = await getSession();
  const admin = createAdminClient();

  const current = await accountRow(admin, id);
  if (!current) return refuse("Compte introuvable.");
  const username = input.username === undefined ? current.username : normalizeUsername(input.username);
  const renamed = username !== current.username;
  if (renamed) {
    if (!isValidUsername(username)) return refuse("Identifiant non valide : 3 à 32 caractères, lettres minuscules, chiffres, point, tiret ou tiret bas.");
    const { data: taken } = await admin.from("staff").select("id").eq("username", username).maybeSingle();
    if (taken) return refuse("Cet identifiant est déjà utilisé.");
  }
  if ((current.app_role === "admin" || input.role === "admin") && session?.role !== "admin") return refuse(ADMIN_ONLY);
  if (current.app_role === "admin" && input.role !== "admin") {
    if (id === session?.userId) return refuse("Vous ne pouvez pas retirer votre propre rôle d’administrateur.");
    if ((await otherActiveAdmins(admin, id)) === 0) return refuse("Il doit toujours rester au moins un administrateur actif.");
  }

  if (renamed) {
    // the sign-in address follows the username (never shown, never mailed)
    const { error: renameError } = await admin.auth.admin.updateUserById(id, { email: authEmail(username), email_confirm: true });
    if (renameError) return failed("rename account", renameError);
  }
  const metaError = await setAppMetadata(admin, id, { role: input.role, username });
  if (metaError) return failed("update account role", metaError);
  const isSupervisor = leads(input.role, input.isSupervisor ?? current.is_supervisor);
  const { error } = await admin.from("staff").update({ app_role: input.role, username, is_supervisor: isSupervisor }).eq("user_id", id);
  if (error) return failed("update account", error);
  await record("account.edit", current.id, {
    username,
    role: input.role,
    previous_role: current.app_role,
    ...(isSupervisor !== current.is_supervisor ? { team_lead: isSupervisor } : {}),
    ...(renamed ? { previous_username: current.username } : {}),
  });
  return ok({ username, isSupervisor });
}

/** New temporary password (shown once, valid TEMPORARY_PASSWORD_DAYS); the person must change it at next sign-in. */
export async function resetAccountPassword(id: string) {
  const denied = await deny("accounts.manage");
  if (denied) return denied;
  const session = await getSession();
  const admin = createAdminClient();
  const current = await accountRow(admin, id);
  if (!current) return refuse("Compte introuvable.");
  if (current.app_role === "admin" && session?.role !== "admin") return refuse(ADMIN_ONLY);
  const password = temporaryPassword();
  const expiresAt = temporaryPasswordExpiry();
  const { error } = await admin.auth.admin.updateUserById(id, { password });
  if (error) return failed("reset password", error);
  const metaError = await setAppMetadata(admin, id, { must_change_password: true, temporary_password_expires_at: expiresAt });
  if (metaError) return failed("flag password change", metaError);
  await admin.from("staff").update({ must_change_password: true }).eq("user_id", id);
  await record("account.reset_password", current.id, { username: current.username });
  return ok({ temporaryPassword: password, expiresAt });
}

/** Disables (sign-in refused) or re-enables an account. Never yourself, never the last admin. */
export async function setAccountActive(id: string, active: boolean) {
  const denied = await deny("accounts.manage");
  if (denied) return denied;
  const session = await getSession();
  const admin = createAdminClient();
  const current = await accountRow(admin, id);
  if (!current) return refuse("Compte introuvable.");
  if (current.app_role === "admin" && session?.role !== "admin") return refuse(ADMIN_ONLY);
  if (!active) {
    if (id === session?.userId) return refuse("Vous ne pouvez pas désactiver votre propre compte.");
    if (current.app_role === "admin" && (await otherActiveAdmins(admin, id)) === 0) return refuse("Il doit toujours rester au moins un administrateur actif.");
  }
  // ~100 years: Supabase refuses sign-in for a banned user; "none" lifts it
  const { error } = await admin.auth.admin.updateUserById(id, { ban_duration: active ? "none" : "876000h" });
  if (error) return failed("change account status", error);
  await admin.from("staff").update({ is_active: active }).eq("user_id", id);
  await record(active ? "account.enable" : "account.disable", current.id, { username: current.username });
  return ok();
}

// =====================================================================
// ROOM INVENTORY
// =====================================================================

export type RoomInput = { room_number: string; floor: number; block: string };

/** Door QR code: same rule as scripts/room_layout.js, so codes match the seed. Made with the number; kept while the number stays. */
const roomQrCode = (number: string, block: string) =>
  `QR-${number}-${createHash("sha256").update(`HOTEL_DOOR_${number}_${block}`).digest("hex").slice(0, 16)}`;

/** Number and floor as typed (rules in lib/rooms.ts); the block is checked against the list by the caller. */
function checkRoom(input: RoomInput) {
  const number = input.room_number.trim();
  const problem = roomNumberProblem(number) ?? floorProblem(input.floor);
  if (problem) return { valid: false as const, refusal: refuse(problem) };
  return { valid: true as const, number, floor: input.floor };
}

export async function createRoom(input: RoomInput) {
  const denied = await deny("rooms.inventory");
  if (denied) return denied;
  const checked = checkRoom(input);
  if (!checked.valid) return checked.refusal;
  const supabase = await db();
  const blockProblem = await blockRefusal(supabase, input.block);
  if (blockProblem) return refuse(blockProblem);
  const { data: taken } = await supabase.from("rooms").select("id").eq("room_number", checked.number).maybeSingle();
  if (taken) return refuse(`La chambre ${checked.number} existe déjà.`);
  const { data, error } = await supabase
    .from("rooms")
    .insert({ room_number: checked.number, floor: checked.floor, block: input.block, is_occupied: false, cleaning_status: "CLEAN", qr_code_hash: roomQrCode(checked.number, input.block) })
    .select("*")
    .single();
  if (error) return failed("create room", error);
  await record("room.create", data.id, { room_number: checked.number, floor: checked.floor, block: input.block });
  revalidateApp();
  return ok(data);
}

/**
 * Adds a run of rooms on one floor and in one block (« Ajouter une série »), free and
 * clean. Numbers already in use are left as they are and counted as skipped.
 */
export async function createRoomRange(input: RoomRange & { floor: number; block: string }) {
  const denied = await deny("rooms.inventory");
  if (denied) return denied;
  const floor = floorProblem(input.floor);
  if (floor) return refuse(floor);
  const run = rangeNumbers(input);
  if ("problem" in run) return refuse(run.problem);
  const supabase = await db();
  const blockProblem = await blockRefusal(supabase, input.block);
  if (blockProblem) return refuse(blockProblem);

  const { data: existing, error: readError } = await supabase.from("rooms").select("room_number").in("room_number", run.numbers);
  if (readError) return failed("read existing rooms", readError);
  const taken = new Set((existing ?? []).map((r) => r.room_number as string));
  const fresh = run.numbers.filter((n) => !taken.has(n));
  if (!fresh.length) return refuse("Toutes ces chambres existent déjà.");

  const { error } = await supabase
    .from("rooms")
    .insert(fresh.map((n) => ({ room_number: n, floor: input.floor, block: input.block, is_occupied: false, cleaning_status: "CLEAN", qr_code_hash: roomQrCode(n, input.block) })));
  if (error) return failed("create rooms", error);
  await record("room.create_range", null, { floor: input.floor, block: input.block, first: fresh[0], last: fresh[fresh.length - 1], created: fresh.length, skipped: taken.size });
  revalidateApp();
  return ok({ created: fresh.length, skipped: taken.size });
}

export async function updateRoom(id: number, input: RoomInput) {
  const denied = await deny("rooms.inventory");
  if (denied) return denied;
  const checked = checkRoom(input);
  if (!checked.valid) return checked.refusal;
  const supabase = await db();
  const { data: current, error: readError } = await supabase.from("rooms").select("room_number, block").eq("id", id).maybeSingle();
  if (readError) return failed("read room", readError);
  if (!current) return refuse("Chambre introuvable.");
  const blockProblem = await blockRefusal(supabase, input.block, current.block);
  if (blockProblem) return refuse(blockProblem);
  const { data: taken } = await supabase.from("rooms").select("id").eq("room_number", checked.number).neq("id", id).maybeSingle();
  if (taken) return refuse(`La chambre ${checked.number} existe déjà.`);
  // the door's QR code changes only with the number: a printed code stays valid otherwise
  const renumbered = current.room_number !== checked.number;
  const { error } = await supabase
    .from("rooms")
    .update({ room_number: checked.number, floor: checked.floor, block: input.block, ...(renumbered ? { qr_code_hash: roomQrCode(checked.number, input.block) } : {}) })
    .eq("id", id);
  if (error) return failed("update room", error);
  await record("room.edit", id, { room_number: checked.number, floor: checked.floor, block: input.block });
  revalidateApp();
  return ok();
}

/** How the plan draws a corridor: odd numbers on one side and even on the other, or one row. */
export async function setRoomSidesByParity(on: boolean) {
  const denied = await deny("rooms.inventory");
  if (denied) return denied;
  const hotel = await loadHotel();
  const { error } = await (await db()).from("hotels").update({ room_sides_by_parity: on }).eq("id", hotel.id);
  if (error) return failed("set the room plan", error);
  await record("room.layout", hotel.id, { sides_by_parity: on });
  revalidateApp();
  return ok();
}

/** Deletes a room, refused while it has requests or guests (their history would go with it). */
export async function deleteRoom(id: number) {
  const denied = await deny("rooms.inventory");
  if (denied) return denied;
  const supabase = await db();
  const [{ count: requests }, { count: guests }] = await Promise.all([
    supabase.from("reclamations").select("id", { count: "exact", head: true }).eq("room_id", id),
    supabase.from("residents").select("id", { count: "exact", head: true }).eq("room_id", id),
  ]);
  if (requests || guests)
    return refuse(
      `Cette chambre a ${[requests ? `${requests} demande${requests > 1 ? "s" : ""}` : "", guests ? `${guests} client${guests > 1 ? "s" : ""}` : ""].filter(Boolean).join(" et ")} : suppression impossible.`
    );
  const { data: room } = await supabase.from("rooms").select("room_number").eq("id", id).maybeSingle();
  const { error } = await supabase.from("rooms").delete().eq("id", id);
  if (error) return failed("delete room", error);
  await record("room.delete", id, { room_number: room?.room_number ?? null });
  revalidateApp();
  return ok();
}
