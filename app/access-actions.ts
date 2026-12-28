"use server";

import { REQUIRES, capabilityLabel, isEditableCapability } from "@/lib/access";
import { isCapability, type Capability } from "@/lib/permissions";
import { isRole, ROLE_LABEL } from "@/lib/roles";
import { db, failed, ok, record, refuse, revalidateApp } from "@/lib/server/actions-kit";
import { stale } from "@/lib/server/clash";
import { deny } from "@/lib/server/session";

export async function setRoleRights(role: string, capabilities: string[], seen: string[]) {
  const denied = await deny("access.manage");
  if (denied) return denied;
  if (!isRole(role) || role === "admin") return refuse("Cet accès ne se modifie pas.");
  if (!Array.isArray(capabilities) || !Array.isArray(seen) || !capabilities.every(isCapability) || !seen.every(isCapability)) return refuse("Droit inconnu.");
  const wanted = [...new Set(capabilities)] as Capability[];
  const locked = wanted.find((c) => !isEditableCapability(c));
  if (locked) return refuse(`« ${capabilityLabel(locked)} » reste à l’administrateur.`);
  for (const capability of wanted) {
    const missing = (REQUIRES[capability] ?? []).find((need) => !wanted.includes(need));
    if (missing) return refuse(`« ${capabilityLabel(capability)} » demande aussi « ${capabilityLabel(missing)} ».`);
  }

  const supabase = await db();
  const { data, error } = await supabase.rpc("set_role_rights", { p_role: role, p_capabilities: wanted, p_seen: [...new Set(seen)] }).single();
  if (error) return failed("set a role's rights", error);
  const { added, removed, stale: changed } = data as { added: string[]; removed: string[]; stale: boolean };
  if (changed) return stale(`L’accès « ${ROLE_LABEL[role]} » a été modifié entre-temps. Rien n’a été enregistré : voici ses droits à jour.`);
  if (!added.length && !removed.length) return ok();
  await record("access.change", role, { role, role_label: ROLE_LABEL[role], added, removed });
  revalidateApp();
  return ok();
}
