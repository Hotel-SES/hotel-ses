import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ShieldCheck } from "lucide-react";
import { Panel, PageStack } from "@/components/features/Panel";
import { AccessMatrix, type RoleRights } from "@/components/features/AccessMatrix";
import { can, isCapability, type Capability } from "@/lib/permissions";
import { ROLES, isRole, type Role } from "@/lib/roles";
import { requireRoute } from "@/lib/server/session";
import { createClient } from "@/utils/supabase/server";

export const metadata: Metadata = { title: "Droits d’accès · Hotel SES" };

/**
 * What each access role can see and do (components/features/AccessMatrix.tsx), from
 * the rights stored in role_capabilities; the admin edits them here. With them, how
 * many active accounts have each access, for the confirmation before saving.
 */
export default async function AccessPage() {
  const session = await requireRoute("/admin/access");
  const supabase = createClient(await cookies());
  const [rights, accounts] = await Promise.all([
    supabase.from("role_capabilities").select("role, capability"),
    supabase.from("staff").select("app_role").not("user_id", "is", null).eq("is_active", true),
  ]);
  // a page that edits the rights: a failed read shows the error page, never empty rights that could be saved over the real ones
  if (rights.error) throw new Error(`Could not load the rights: ${rights.error.message}`);
  if (accounts.error) console.error("Failed to count the accounts per access:", accounts.error);

  const saved = Object.fromEntries(ROLES.filter((r) => r !== "admin").map((r) => [r, [] as Capability[]])) as Record<Exclude<Role, "admin">, Capability[]>;
  for (const row of rights.data ?? []) if (isRole(row.role) && row.role !== "admin" && isCapability(row.capability)) saved[row.role].push(row.capability);
  const counts: Partial<Record<Role, number>> = {};
  for (const row of accounts.data ?? []) if (isRole(row.app_role)) counts[row.app_role] = (counts[row.app_role] ?? 0) + 1;

  const editable = can(session.rights, "access.manage");
  return (
    <PageStack>
      <Panel
        title="Droits d’accès"
        description={
          editable
            ? "Ce que chaque accès permet de voir et de faire, pour tous ceux qui l’ont : modifiez-le ici. Une personne reçoit l’accès de sa fonction quand elle est ajoutée dans Personnel ; le responsable informatique le change dans Comptes."
            : "Ce que chaque accès permet de voir et de faire. L’administrateur le modifie ici. Une personne reçoit l’accès de sa fonction quand elle est ajoutée dans Personnel ; le responsable informatique le change dans Comptes."
        }
        icon={<ShieldCheck />}
        bodyClassName="p-0 md:p-0"
      >
        <AccessMatrix saved={saved as RoleRights} accounts={counts} editable={editable} />
      </Panel>
    </PageStack>
  );
}
