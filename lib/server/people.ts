import "server-only";
import { randomInt } from "node:crypto";
import { authEmail, isValidUsername, normalizeUsername, passwordProblem, proposeUsername, temporaryPasswordExpiry } from "@/lib/accounts";
import type { Role } from "@/lib/roles";
import { createAdminClient } from "@/utils/supabase/admin";
import { ACCOUNT_COLUMNS, type AccountRow } from "./accounts";
import { removeFromRooms } from "./livekit";

/**
 * A person at the hotel is one record with its own account: there is no employee
 * without a sign-in and no sign-in without an employee. This module is the only
 * place that adds or removes one, for HR (Personnel) and for the IT manager (Comptes).
 * It uses the secret key: callers check the capability first.
 */

type Admin = ReturnType<typeof createAdminClient>;

/** Unambiguous characters (no 0/O, 1/l/I) so a temporary password can be read aloud. */
const PASSWORD_ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";

/** 12 random characters with at least one letter and one digit. */
export function temporaryPassword(): string {
  for (;;) {
    const value = Array.from({ length: 12 }, () => PASSWORD_ALPHABET[randomInt(PASSWORD_ALPHABET.length)]).join("");
    if (!passwordProblem(value)) return value;
  }
}

export interface NewPerson {
  fullName: string;
  department: string;
  job: string;
  role: Role;
  /** Typed by hand; generated from the name (prenom.nom) when left out. */
  username?: string;
  isSupervisor?: boolean;
  phone?: string | null;
  skillTags?: string[];
  onShift?: boolean;
  /** Added by a chef: the account stays closed until HR approves it (approvePerson). */
  awaitsApproval?: boolean;
}

/** ~100 years: Supabase refuses sign-in for a banned user; "none" lifts it. */
export const CLOSED = "876000h";

export type CreatedPerson = { ok: true; row: AccountRow; temporaryPassword: string; expiresAt: string } | { ok: false; error: string; message?: string };

/**
 * Adds a person: the employee record and its sign-in, with a temporary password
 * (shown once, changed at first sign-in, refused after TEMPORARY_PASSWORD_DAYS). Nothing half-made is left behind when a
 * step fails.
 */
export async function createPerson(admin: Admin, person: NewPerson): Promise<CreatedPerson> {
  const fullName = person.fullName.trim();
  if (!fullName) return { ok: false, error: "Le nom est obligatoire." };
  if (!person.department.trim() || !person.job.trim()) return { ok: false, error: "Service et fonction sont obligatoires." };

  const { data: taken, error: takenError } = await admin.from("staff").select("username").not("username", "is", null);
  if (takenError) return { ok: false, error: "Impossible de vérifier les identifiants existants.", message: takenError.message };
  const used = taken.map((t) => t.username as string);
  const username = person.username ? normalizeUsername(person.username) : proposeUsername(fullName, used);
  if (!isValidUsername(username)) return { ok: false, error: "Identifiant non valide : 3 à 32 caractères, lettres minuscules, chiffres, point, tiret ou tiret bas." };
  if (used.includes(username)) return { ok: false, error: "Cet identifiant est déjà utilisé." };

  const { data: staff, error: staffError } = await admin
    .from("staff")
    .insert({
      full_name: fullName,
      role: person.job,
      department: person.department,
      phone_number: person.phone || null,
      skill_tags: person.skillTags ?? [],
      shift_status: person.onShift ? "ON_SHIFT" : "OFF_SHIFT",
      is_present: person.onShift === true,
      last_clock_in: person.onShift ? new Date().toISOString() : null,
    })
    .select("id")
    .single();
  if (staffError || !staff) return { ok: false, error: "Impossible d’ajouter la personne.", message: staffError?.message };

  const password = temporaryPassword();
  const expiresAt = temporaryPasswordExpiry();
  const { data: created, error: userError } = await admin.auth.admin.createUser({
    email: authEmail(username),
    password,
    email_confirm: true,
    app_metadata: { role: person.role, username, must_change_password: true, temporary_password_expires_at: expiresAt },
    user_metadata: { display_name: fullName },
    ...(person.awaitsApproval && { ban_duration: CLOSED }),
  });
  if (userError || !created.user) {
    await admin.from("staff").delete().eq("id", staff.id);
    return { ok: false, error: "Impossible de créer le compte.", message: userError?.message };
  }

  const { data: row, error: linkError } = await admin
    .from("staff")
    .update({ user_id: created.user.id, username, app_role: person.role, is_active: !person.awaitsApproval, approval_requested_at: person.awaitsApproval ? new Date().toISOString() : null, must_change_password: true, is_supervisor: person.isSupervisor === true })
    .eq("id", staff.id)
    .select(ACCOUNT_COLUMNS)
    .single();
  if (linkError || !row) {
    await admin.auth.admin.deleteUser(created.user.id);
    await admin.from("staff").delete().eq("id", staff.id);
    return { ok: false, error: "Impossible de créer le compte.", message: linkError?.message };
  }
  return { ok: true, row: row as AccountRow, temporaryPassword: password, expiresAt };
}

/** Opens an account a chef added: its temporary password counts from now, and the person starts on shift. Null when it no longer waits. */
export async function approvePerson(admin: Admin, staffId: number): Promise<{ row: AccountRow | null } | { error: { message: string } }> {
  const { data: waiting, error: readError } = await admin.from("staff").select(ACCOUNT_COLUMNS).eq("id", staffId).not("approval_requested_at", "is", null).maybeSingle();
  if (readError) return { error: readError };
  const row = waiting as AccountRow | null;
  if (!row) return { row: null };
  const { data: opened, error } = await admin
    .from("staff")
    .update({ approval_requested_at: null, is_active: true, shift_status: "ON_SHIFT", is_present: true, last_clock_in: new Date().toISOString() })
    .eq("id", staffId)
    .not("approval_requested_at", "is", null)
    .select("id");
  if (error) return { error };
  if (!opened.length) return { row: null };
  const { data: account, error: accountError } = await admin.auth.admin.getUserById(row.user_id);
  const { error: openError } = account.user
    ? await admin.auth.admin.updateUserById(row.user_id, { ban_duration: "none", app_metadata: { ...account.user.app_metadata, temporary_password_expires_at: temporaryPasswordExpiry() } })
    : { error: accountError ?? { message: "Compte introuvable" } };
  if (openError) {
    const { error: undoError } = await admin.from("staff").update({ approval_requested_at: row.approval_requested_at, is_active: false, shift_status: "OFF_SHIFT", is_present: false }).eq("id", staffId);
    if (undoError) console.error("Failed to put the account back to waiting:", undoError);
    return { error: openError };
  }
  return { row };
}

/** Merges into an account's signed session data (role, username…): read by the proxy and the pages. */
export async function setAppMetadata(admin: Admin, id: string, patch: Record<string, unknown>) {
  const { data, error } = await admin.auth.admin.getUserById(id);
  if (error || !data.user) return error ?? { message: "Compte introuvable" };
  const { error: updateError } = await admin.auth.admin.updateUserById(id, { app_metadata: { ...data.user.app_metadata, ...patch } });
  return updateError;
}

/**
 * A new temporary password (shown once, valid TEMPORARY_PASSWORD_DAYS), to change at the next
 * sign-in; whoever is signed in with the old one is signed out.
 */
export async function renewPassword(admin: Admin, userId: string): Promise<{ password: string; expiresAt: string } | { error: { message: string } }> {
  const password = temporaryPassword();
  const expiresAt = temporaryPasswordExpiry();
  const { error } = await admin.auth.admin.updateUserById(userId, { password });
  if (error) return { error };
  const metaError = await setAppMetadata(admin, userId, { must_change_password: true, temporary_password_expires_at: expiresAt });
  if (metaError) return { error: metaError };
  const { error: flagError } = await admin.from("staff").update({ must_change_password: true }).eq("user_id", userId);
  if (flagError) return { error: flagError };
  const endError = await endSessions(admin, userId);
  if (endError) return { error: endError };
  await leaveLiveMeetings(admin, userId);
  return { password, expiresAt };
}

/** Active admins other than the account `exceptUserId`: an admin must always remain. */
export async function otherActiveAdmins(admin: Admin, exceptUserId: string | null) {
  let query = admin.from("staff").select("id", { count: "exact", head: true }).eq("app_role", "admin").eq("is_active", true).not("user_id", "is", null);
  if (exceptUserId) query = query.neq("user_id", exceptUserId);
  const { count } = await query;
  return count ?? 0;
}

/**
 * Why this account may not be removed by this caller, or null. The same rule for
 * deleting a person and for anonymising their record.
 */
export async function removalProblem(admin: Admin, target: { user_id: string | null; app_role: string | null }, caller: { userId: string; role: Role }): Promise<string | null> {
  if (target.user_id === caller.userId) return "Vous ne pouvez pas retirer votre propre fiche.";
  if (target.app_role === "admin") {
    if (caller.role !== "admin") return "Seul un administrateur peut retirer un administrateur.";
    if ((await otherActiveAdmins(admin, target.user_id)) === 0) return "Il doit toujours rester au moins un administrateur actif.";
  }
  return null;
}

/** Removes a person's sign-in (their account is gone; used when the person leaves). */
export async function removeSignIn(admin: Admin, userId: string | null): Promise<{ message: string } | null> {
  if (!userId) return null;
  const { error } = await admin.auth.admin.deleteUser(userId);
  if (!error) await leaveLiveMeetings(admin, userId);
  return error ? { message: error.message } : null;
}

/**
 * Ends every session of an account (a new password, a disabled account): each device is
 * signed out at its next request. Disabling does it in the database too (trigger on staff).
 */
export async function endSessions(admin: Admin, userId: string): Promise<{ message: string } | null> {
  const { error } = await admin.rpc("end_account_sessions", { p_user: userId });
  return error ? { message: error.message } : null;
}

/** Takes an account out of the meetings going on now (a call stays open once joined). */
export async function leaveLiveMeetings(admin: Admin, userId: string): Promise<void> {
  const { data, error } = await admin.from("meetings").select("room").is("ended_at", null);
  if (error) console.error("Failed to read the live meetings:", error);
  if (data?.length) await removeFromRooms(data.map((m) => m.room as string), userId);
}
