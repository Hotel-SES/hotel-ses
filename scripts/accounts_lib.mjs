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

export const ROLES = ["reception", "rh", "gm", "maintenance", "housekeeping", "it", "admin"];

/** Job and service given to an employee record created for an account, by access role (HR corrects them in Personnel). */
const DEFAULT_POSITION = {
  reception: { job: "receptionist", department: "RECEPTION" },
  rh: { job: "hr_specialist", department: "HUMAN_RESOURCES" },
  gm: { job: "manager", department: "MANAGEMENT" },
  maintenance: { job: "maintenance", department: "TECHNICAL" },
  housekeeping: { job: "housekeeper", department: "HOUSEKEEPING" },
  it: { job: "it_manager", department: "MANAGEMENT" },
  admin: { job: "manager", department: "MANAGEMENT" },
};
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

/** 12 characters, letters and digits, nothing ambiguous to read aloud. */
export function temporaryPassword() {
  for (;;) {
    const value = Array.from({ length: 12 }, () => PASSWORD_ALPHABET[randomInt(PASSWORD_ALPHABET.length)]).join("");
    if (/[a-zA-Z]/.test(value) && /\d/.test(value)) return value;
  }
}

/**
 * Gives an employee a sign-in with a temporary password (changed at first sign-in).
 * With `staffId` the employee is one already on file; without it, an employee record
 * named `displayName` is created. Returns { created: true, password } or
 * { created: false, reason }.
 */
export async function createAccount(admin, { username, role, displayName, staffId = null, isSupervisor = false }) {
  username = username.trim().toLowerCase();
  if (!USERNAME_PATTERN.test(username)) return { created: false, reason: `invalid username "${username}"` };
  if (!ROLES.includes(role)) return { created: false, reason: `invalid role "${role}" (${ROLES.join(", ")})` };

  const { data: taken } = await admin.from("staff").select("id").eq("username", username).maybeSingle();
  if (taken) return { created: false, reason: `username "${username}" already exists` };

  let fullName = displayName;
  let addedNow = false;
  if (staffId) {
    const { data: person } = await admin.from("staff").select("full_name, user_id").eq("id", staffId).maybeSingle();
    if (!person) return { created: false, reason: `no employee ${staffId}` };
    if (person.user_id) return { created: false, reason: `employee ${staffId} (${person.full_name}) already has an account` };
    fullName = person.full_name;
  } else {
    const { job, department } = DEFAULT_POSITION[role];
    const { data: person, error } = await admin
      .from("staff")
      .insert({ full_name: displayName, role: job, department, shift_status: "OFF_SHIFT", is_present: false, skill_tags: [] })
      .select("id")
      .single();
    if (error) return { created: false, reason: error.message };
    staffId = person.id;
    addedNow = true;
  }
  const undo = async (userId) => {
    if (userId) await admin.auth.admin.deleteUser(userId);
    if (addedNow) await admin.from("staff").delete().eq("id", staffId);
  };

  const password = temporaryPassword();
  const { data, error } = await admin.auth.admin.createUser({
    email: `${username}@${AUTH_EMAIL_DOMAIN}`,
    password,
    email_confirm: true,
    app_metadata: { role, username, must_change_password: true },
    user_metadata: { display_name: fullName },
  });
  if (error) {
    await undo();
    return { created: false, reason: error.message };
  }

  const { error: linkError } = await admin
    .from("staff")
    .update({ user_id: data.user.id, username, app_role: role, is_active: true, must_change_password: true, is_supervisor: isSupervisor })
    .eq("id", staffId);
  if (linkError) {
    await undo(data.user.id);
    return { created: false, reason: linkError.message };
  }
  return { created: true, password };
}
