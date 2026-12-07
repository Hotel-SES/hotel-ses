"use server";

import { REQUIRES, capabilityLabel, isEditableCapability } from "@/lib/access";
import { isCapability, type Capability } from "@/lib/permissions";
import { isRole, ROLE_LABEL } from "@/lib/roles";
import { db, failed, ok, record, refuse, revalidateApp } from "@/lib/server/actions-kit";
import { deny } from "@/lib/server/session";

/**
 * « Droits d’accès »: the admin sets what one access role may do. The rights are rows
 * of role_capabilities, which the app (lib/server/session.ts) and the database's own
 * rules (app_can) read on every request: the change applies at the next page each
 * person opens. The database lets only the admin write them; the admin's own rights
 * are not stored and never change.
 */
export async function setRoleRights(role: string, capabilities: string[]) {
  const denied = await deny("access.manage");
  if (denied) return denied;
  if (!isRole(role) || role === "admin") return refuse("Cet accès ne se modifie pas.");
  if (!capabilities.every(isCapability)) return refuse("Droit inconnu.");
  const wanted = [...new Set(capabilities)] as Capability[];
  const locked = wanted.find((c) => !isEditableCapability(c));
  if (locked) return refuse(`« ${capabilityLabel(locked)} » reste à l’administrateur.`);
  // a right without what it needs would show a button on a page the role cannot open
  for (const capability of wanted) {
    const missing = (REQUIRES[capability] ?? []).find((need) => !wanted.includes(need));
    if (missing) return refuse(`« ${capabilityLabel(capability)} » demande aussi « ${capabilityLabel(missing)} ».`);
  }

  // one transaction: added and removed together, or nothing (supabase set_role_rights)
  const supabase = await db();
  const { data, error } = await supabase.rpc("set_role_rights", { p_role: role, p_capabilities: wanted }).single();
  if (error) return failed("set a role's rights", error);
  const { added, removed } = data as { added: string[]; removed: string[] };
  if (!added.length && !removed.length) return ok();
  await record("access.change", role, { role, role_label: ROLE_LABEL[role], added, removed });
  revalidateApp();
  return ok();
}
