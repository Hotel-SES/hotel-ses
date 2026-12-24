"use server";

import type { Role } from "@/lib/roles";
import { db, failed, offeredJob, ok, record, refuse, revalidateApp } from "@/lib/server/actions-kit";
import { ACCOUNT_COLUMNS, type AccountRow } from "@/lib/server/accounts";
import { notify, staffWithRole } from "@/lib/server/notify";
import { createPerson, renewPassword } from "@/lib/server/people";
import { getOwnStaff, getSession, NOT_ALLOWED } from "@/lib/server/session";
import { mayRenewPassword, teamAccountRole } from "@/lib/workspaces";
import { createAdminClient } from "@/utils/supabase/admin";

/**
 * The accounts of a service, managed by its own chef (lib/workspaces.ts CHEF_ACCOUNTS says
 * which services) or the admin: add a person, renew a password. Accounts are written with
 * the secret key, so these checks are the only guard: the service must be the caller's own,
 * and the access given or touched the service's ordinary one, never more.
 */
async function guard(department: string): Promise<{ role: Role; staffId: number | null } | null> {
  const [session, me] = await Promise.all([getSession(), getOwnStaff()]);
  if (!session || session.mustChangePassword) return null;
  const role = teamAccountRole(department, session.role, me);
  return role ? { role, staffId: me?.id ?? null } : null;
}

/** Adds a person to the service, with their account: ordinary access, never chef. */
export async function addTeamMember(department: string, data: { full_name: string; role: string; phone_number?: string }) {
  const allowed = await guard(department);
  if (!allowed) return NOT_ALLOWED;
  const job = await offeredJob(await db(), data.role, department);
  if ("refusal" in job) return refuse(job.refusal);
  if (job.access !== allowed.role) return refuse("Cette fonction donne un autre accès : demandez aux RH.");
  const created = await createPerson(createAdminClient(), { fullName: data.full_name, department, job: data.role, role: allowed.role, phone: data.phone_number, onShift: true });
  if (!created.ok) return created.message ? failed("add team member", { message: created.message }) : refuse(created.error);

  const { row } = created;
  const news = { kind: "account.created", title: "Nouvelle personne ajoutée", body: `${row.full_name} (${row.username})` } as const;
  const [it, rh] = await Promise.all([staffWithRole("it"), staffWithRole("rh")]);
  await Promise.all([notify(it, { ...news, link: "/admin/accounts" }), notify(rh, { ...news, link: "/staff" })]);
  await record("staff.create", row.id, { full_name: row.full_name, department, role: data.role, username: row.username, access_role: allowed.role });
  revalidateApp();
  return ok({ fullName: row.full_name, username: row.username, temporaryPassword: created.temporaryPassword, expiresAt: created.expiresAt });
}

/** A new temporary password for someone of the service: not oneself, not the chef, not a wider access. */
export async function renewTeamPassword(department: string, staffId: number) {
  const allowed = await guard(department);
  if (!allowed) return NOT_ALLOWED;
  const admin = createAdminClient();
  const { data } = await admin.from("staff").select(ACCOUNT_COLUMNS).eq("id", staffId).eq("department", department).eq("is_active", true).maybeSingle();
  const target = data as AccountRow | null;
  if (!target?.user_id || !mayRenewPassword(target, allowed)) return refuse("Vous ne pouvez pas changer le mot de passe de cette personne.");
  const renewed = await renewPassword(admin, target.user_id);
  if ("error" in renewed) return failed("renew team password", renewed.error);
  await record("account.reset_password", target.id, { username: target.username });
  revalidateApp();
  return ok({ fullName: target.full_name, username: target.username, temporaryPassword: renewed.password, expiresAt: renewed.expiresAt });
}
