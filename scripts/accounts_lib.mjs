/**
 * Shared by the account scripts (create_account.mjs, seed_demo_accounts.mjs).
 * Same rules as the app (lib/accounts.ts, app/admin-actions.ts): keep them in step.
 *
 * Needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SECRET_KEY, read from .env.local
 * (gitignored) then .env. The secret key never goes in the committed .env.
 */
import { existsSync, readFileSync } from "node:fs";
import { randomInt } from "node:crypto";
import { createClient } from "@supabase/supabase-js";

export const ROLES = ["reception", "rh", "gm", "maintenance", "housekeeping", "staff", "it", "admin"];

/** Job and service of an employee record created for an account, by access role (HR corrects them in Personnel). */
const DEFAULT_POSITION = {
  reception: { job: "receptionist", department: "RECEPTION" },
  rh: { job: "hr_specialist", department: "HUMAN_RESOURCES" },
  gm: { job: "manager", department: "MANAGEMENT" },
  maintenance: { job: "maintenance", department: "TECHNICAL" },
  housekeeping: { job: "housekeeper", department: "HOUSEKEEPING" },
  staff: { job: "manager", department: "MANAGEMENT" },
  it: { job: "it_manager", department: "MANAGEMENT" },
  admin: { job: "manager", department: "MANAGEMENT" },
};

/** The access a fonction gives (« Configuration »: list_items.access_role), as the app gives it; "staff" for an unknown one. */
export async function jobAccess(db, job) {
  const { data, error } = await db.from("list_items").select("access_role").eq("list", "job").eq("code", job).maybeSingle();
  if (error) throw new Error(`read the access of ${job}: ${error.message}`);
  return data?.access_role ?? "staff";
}

/** "Sami Ben Salah" -> "sami.bensalah", with a number when taken (same rule as lib/accounts.ts proposeUsername). */
export function proposeUsername(fullName, taken = []) {
  const [first, ...rest] = fullName
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
  if (!first) return "";
  const base = (rest.length ? `${first}.${rest.join("")}` : first).slice(0, 29).padEnd(3, "0");
  const used = new Set(taken);
  if (!used.has(base)) return base;
  for (let n = 2; ; n++) if (!used.has(`${base}${n}`)) return `${base}${n}`;
}

export const authEmail = (username) => `${username}@${AUTH_EMAIL_DOMAIN}`;

const USERNAME_PATTERN = /^[a-z0-9][a-z0-9._-]{2,31}$/;
const AUTH_EMAIL_DOMAIN = "staff.hotel-ses.local";
const PASSWORD_ALPHABET = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789";

function loadEnv() {
  for (const file of [".env.local", ".env"]) {
    if (!existsSync(file)) continue;
    for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
      const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/);
      if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "");
    }
  }
}

export function adminClient() {
  loadEnv();
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) {
    console.error("Missing NEXT_PUBLIC_SUPABASE_URL or SUPABASE_SECRET_KEY (put the secret key in .env.local).");
    process.exit(1);
  }
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/** Same rule as lib/accounts.ts: a temporary password lapses after TEMPORARY_PASSWORD_DAYS. */
export const TEMPORARY_PASSWORD_DAYS = 7;
export const temporaryPasswordExpiry = (from = new Date()) => new Date(from.getTime() + TEMPORARY_PASSWORD_DAYS * 864e5).toISOString();

/** 12 characters, letters and digits, nothing ambiguous to read aloud. */
export function temporaryPassword() {
  for (;;) {
    const value = Array.from({ length: 12 }, () => PASSWORD_ALPHABET[randomInt(PASSWORD_ALPHABET.length)]).join("");
    if (/[a-zA-Z]/.test(value) && /\d/.test(value)) return value;
  }
}

/**
 * Adds a person: an employee record and their account, with a temporary password
 * (changed at first sign-in). The username is `username`, or prenom.nom from the name.
 * Returns { created: true, username, password } or { created: false, reason }.
 */
export async function createAccount(admin, { username, role, displayName, job, department, isSupervisor = false }) {
  if (!ROLES.includes(role)) return { created: false, reason: `invalid role "${role}" (${ROLES.join(", ")})` };
  const { data: taken, error: takenError } = await admin.from("staff").select("username").not("username", "is", null);
  if (takenError) return { created: false, reason: takenError.message };
  const used = taken.map((t) => t.username);
  username = username ? username.trim().toLowerCase() : proposeUsername(displayName, used);
  if (!USERNAME_PATTERN.test(username)) return { created: false, reason: `invalid username "${username}"` };
  if (used.includes(username)) return { created: false, reason: `username "${username}" already exists` };

  const position = DEFAULT_POSITION[role];
  const { data: person, error } = await admin
    .from("staff")
    .insert({ full_name: displayName, role: job ?? position.job, department: department ?? position.department, shift_status: "OFF_SHIFT", is_present: false, skill_tags: [] })
    .select("id")
    .single();
  if (error) return { created: false, reason: error.message };

  const result = await giveSignIn(admin, { staffId: person.id, username, role, displayName, isSupervisor });
  if (!result.created) await admin.from("staff").delete().eq("id", person.id);
  return result;
}

/**
 * Gives an existing employee record its sign-in. `password` is a temporary one to hand
 * over; without it a random one nobody knows is set, and the IT manager resets it
 * (Comptes → Réinitialiser) when the person needs to sign in.
 */
export async function giveSignIn(admin, { staffId, username, role, displayName, isSupervisor = false, password = temporaryPassword() }) {
  const { data, error } = await admin.auth.admin.createUser({
    email: authEmail(username),
    password,
    email_confirm: true,
    app_metadata: { role, username, must_change_password: true, temporary_password_expires_at: temporaryPasswordExpiry() },
    user_metadata: { display_name: displayName },
  });
  if (error) return { created: false, reason: error.message };
  const { error: linkError } = await admin
    .from("staff")
    .update({ user_id: data.user.id, username, app_role: role, is_active: true, must_change_password: true, is_supervisor: isSupervisor })
    .eq("id", staffId);
  if (linkError) {
    await admin.auth.admin.deleteUser(data.user.id);
    return { created: false, reason: linkError.message };
  }
  return { created: true, username, password };
}
