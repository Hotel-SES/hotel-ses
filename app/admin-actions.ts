"use server";

import { createHash, randomInt } from "node:crypto";
import { authEmail, isValidUsername, normalizeUsername, passwordProblem } from "@/lib/accounts";
import { isRole, type Role } from "@/lib/roles";
import { db, failed, ok, record, refuse, revalidateApp } from "@/lib/server/actions-kit";
import { deny, getSession } from "@/lib/server/session";
import { ACCOUNT_COLUMNS, toAccount, type AccountRow } from "@/lib/server/accounts";
import { createAdminClient } from "@/utils/supabase/admin";

/**
 * Administration: accounts (capability accounts.manage: the IT manager and the admin)
 * and the room inventory (rooms.inventory: the admin only). An account is an employee
 * (staff) with a sign-in. Accounts go through the secret-key client: creating Auth users,
 * writing app_metadata (the role inside the signed session) and the employee's sign-in
 * fields, which no signed-in role can write.
 */

// =====================================================================
// ACCOUNTS
// =====================================================================

type Admin = ReturnType<typeof createAdminClient>;

/** Unambiguous characters (no 0/O, 1/l/I) so a temporary password can be read aloud. */
const PASSWORD_ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** 12 random characters with at least one letter and one digit. */
function temporaryPassword(): string {
  for (;;) {
    const value = Array.from({ length: 12 }, () => PASSWORD_ALPHABET[randomInt(PASSWORD_ALPHABET.length)]).join("");
    if (!passwordProblem(value)) return value;
  }
}

/** The person a new account is for: an employee already on file, or a new one. */
export type AccountPerson = { staffId: number } | { fullName: string; department: string; job: string };

export type NewAccountInput = { username: string; role: Role; person: AccountPerson; isSupervisor?: boolean };

/** A team lead exists only in a team role: the flag is dropped with any other. */
const leads = (role: Role, isSupervisor: boolean | undefined) => isSupervisor === true && (role === "maintenance" || role === "housekeeping");

/** Active admins other than the account `exceptUserId`: an admin must always remain. */
async function otherActiveAdmins(admin: Admin, exceptUserId: string) {
  const { count } = await admin
    .from("staff")
    .select("id", { count: "exact", head: true })
    .eq("app_role", "admin")
    .eq("is_active", true)
    .not("user_id", "is", null)
    .neq("user_id", exceptUserId);
  return count ?? 0;
}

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
 * Gives an employee a sign-in, with a temporary password (shown once, changed at
 * first sign-in). The person is an employee on file, or is added to the staff here.
 */
export async function createAccount(input: NewAccountInput) {
  const denied = await deny("accounts.manage");
  if (denied) return denied;
  const session = await getSession();
  const username = normalizeUsername(input.username);
  if (!isValidUsername(username)) return refuse("Identifiant non valide : 3 à 32 caractères, lettres minuscules, chiffres, point, tiret ou tiret bas.");
  if (!isRole(input.role)) return refuse("Rôle non valide.");
  if (input.role === "admin" && session?.role !== "admin") return refuse(ADMIN_ONLY);

  const admin = createAdminClient();
  const { data: taken } = await admin.from("staff").select("id").eq("username", username).maybeSingle();
  if (taken) return refuse("Cet identifiant est déjà utilisé.");

  // the employee: on file, or added now
  let staffId: number;
  let fullName: string;
  let addedNow = false;
  if ("staffId" in input.person) {
    const { data: person, error } = await admin.from("staff").select("id, full_name, user_id").eq("id", input.person.staffId).maybeSingle();
    if (error || !person) return refuse("Employé introuvable.");
    if (person.user_id) return refuse("Cet employé a déjà un compte.");
    staffId = person.id;
    fullName = person.full_name;
  } else {
    fullName = input.person.fullName.trim();
    if (!fullName) return refuse("Le nom est obligatoire.");
    if (!input.person.department.trim() || !input.person.job.trim()) return refuse("Service et fonction sont obligatoires.");
    const { data: person, error } = await admin
      .from("staff")
      .insert({ full_name: fullName, role: input.person.job, department: input.person.department, shift_status: "OFF_SHIFT", is_present: false, skill_tags: [] })
      .select("id")
      .single();
    if (error || !person) return failed("create employee for account", error ?? { message: "Employé non créé" });
    staffId = person.id;
    addedNow = true;
  }
  // nothing half-made is left behind when a later step fails
  const undo = async (userId?: string) => {
    if (userId) await admin.auth.admin.deleteUser(userId);
    if (addedNow) await admin.from("staff").delete().eq("id", staffId);
  };

  const password = temporaryPassword();
  const { data: created, error } = await admin.auth.admin.createUser({
    email: authEmail(username),
    password,
    email_confirm: true,
    app_metadata: { role: input.role, username, must_change_password: true },
    user_metadata: { display_name: fullName },
  });
  if (error || !created.user) {
    await undo();
    return failed("create account", error ?? { message: "Compte non créé" });
  }

  const { data: row, error: linkError } = await admin
    .from("staff")
    .update({ user_id: created.user.id, username, app_role: input.role, is_active: true, must_change_password: true, is_supervisor: leads(input.role, input.isSupervisor) })
    .eq("id", staffId)
    .select(ACCOUNT_COLUMNS)
    .single();
  if (linkError || !row) {
    await undo(created.user.id);
    return failed("attach account to employee", linkError ?? { message: "Compte non rattaché" });
  }

  await record("account.create", staffId, { username, role: input.role, full_name: fullName, employee_added: addedNow });
  revalidateApp();
  return ok({ account: toAccount(row as AccountRow, null), temporaryPassword: password });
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

/** New temporary password (shown once); the person must change it at next sign-in. */
export async function resetAccountPassword(id: string) {
  const denied = await deny("accounts.manage");
  if (denied) return denied;
  const session = await getSession();
  const admin = createAdminClient();
  const current = await accountRow(admin, id);
  if (!current) return refuse("Compte introuvable.");
  if (current.app_role === "admin" && session?.role !== "admin") return refuse(ADMIN_ONLY);
  const password = temporaryPassword();
  const { error } = await admin.auth.admin.updateUserById(id, { password });
  if (error) return failed("reset password", error);
  const metaError = await setAppMetadata(admin, id, { must_change_password: true });
  if (metaError) return failed("flag password change", metaError);
  await admin.from("staff").update({ must_change_password: true }).eq("user_id", id);
  await record("account.reset_password", current.id, { username: current.username });
  return ok({ temporaryPassword: password });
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

/** Removes an employee's sign-in for good. The employee record stays. */
export async function deleteAccount(id: string) {
  const denied = await deny("accounts.manage");
  if (denied) return denied;
  const session = await getSession();
  if (id === session?.userId) return refuse("Vous ne pouvez pas supprimer votre propre compte.");
  const admin = createAdminClient();
  const current = await accountRow(admin, id);
  if (!current) return refuse("Compte introuvable.");
  if (current.app_role === "admin" && session?.role !== "admin") return refuse(ADMIN_ONLY);
  if (current.app_role === "admin" && (await otherActiveAdmins(admin, id)) === 0) return refuse("Il doit toujours rester au moins un administrateur actif.");
  const { error } = await admin.auth.admin.deleteUser(id); // the database empties the employee's user_id
  if (error) return failed("delete account", error);
  const { error: clearError } = await admin
    .from("staff")
    .update({ username: null, app_role: null, is_supervisor: false, is_active: true, must_change_password: false })
    .eq("id", current.id);
  if (clearError) return failed("clear sign-in fields", clearError);
  await record("account.delete", current.id, { username: current.username, role: current.app_role });
  revalidateApp();
  return ok();
}

// =====================================================================
// ROOM INVENTORY
// =====================================================================

const BLOCKS = ["BLOCK_A", "BLOCK_B"] as const;
export type RoomInput = { room_number: string; block: (typeof BLOCKS)[number] };

/** Door QR code: same rule as scripts/room_layout.js, so codes match the seed. */
const roomQrCode = (number: string, block: string) =>
  `QR-${number}-${createHash("sha256").update(`HOTEL_DOOR_${number}_${block}`).digest("hex").slice(0, 16)}`;

/** Floor from the number (1xxx = floor 1…), checked against the hotel's three floors. */
function checkRoom(input: RoomInput) {
  const number = input.room_number.trim();
  if (!/^[1-3]\d{3}$/.test(number)) return { valid: false as const, refusal: refuse("Numéro non valide : 4 chiffres, le premier est l’étage (1 à 3).") };
  if (number.endsWith("13")) return { valid: false as const, refusal: refuse("L’hôtel n’a pas de chambre se terminant par 13.") };
  if (!BLOCKS.includes(input.block)) return { valid: false as const, refusal: refuse("Bloc non valide.") };
  return { valid: true as const, number, floor: Number(number[0]) };
}

export async function createRoom(input: RoomInput) {
  const denied = await deny("rooms.inventory");
  if (denied) return denied;
  const checked = checkRoom(input);
  if (!checked.valid) return checked.refusal;
  const supabase = await db();
  const { data: taken } = await supabase.from("rooms").select("id").eq("room_number", checked.number).maybeSingle();
  if (taken) return refuse(`La chambre ${checked.number} existe déjà.`);
  const { data, error } = await supabase
    .from("rooms")
    .insert({ room_number: checked.number, floor: checked.floor, block: input.block, is_occupied: false, cleaning_status: "CLEAN", qr_code_hash: roomQrCode(checked.number, input.block) })
    .select("*")
    .single();
  if (error) return failed("create room", error);
  await record("room.create", data.id, { room_number: checked.number, block: input.block });
  revalidateApp();
  return ok(data);
}

export async function updateRoom(id: number, input: RoomInput) {
  const denied = await deny("rooms.inventory");
  if (denied) return denied;
  const checked = checkRoom(input);
  if (!checked.valid) return checked.refusal;
  const supabase = await db();
  const { data: taken } = await supabase.from("rooms").select("id").eq("room_number", checked.number).neq("id", id).maybeSingle();
  if (taken) return refuse(`La chambre ${checked.number} existe déjà.`);
  const { error } = await supabase
    .from("rooms")
    .update({ room_number: checked.number, floor: checked.floor, block: input.block, qr_code_hash: roomQrCode(checked.number, input.block) })
    .eq("id", id);
  if (error) return failed("update room", error);
  await record("room.edit", id, { room_number: checked.number, block: input.block });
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
