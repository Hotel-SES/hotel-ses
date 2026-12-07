import type { Metadata } from "next";
import { ShieldCheck } from "lucide-react";
import { Panel, PageStack } from "@/components/features/Panel";
import { AccessMatrix } from "@/components/features/AccessMatrix";
import { requireRoute } from "@/lib/server/session";

export const metadata: Metadata = { title: "Droits d’accès · Hotel SES" };

/** What each role can see and do (components/features/AccessMatrix.tsx). Read-only: drawn from lib/permissions.ts. */
export default async function AccessPage() {
  await requireRoute("/admin/access");
  return (
    <PageStack>
      <Panel
        title="Droits d’accès"
        description="Ce que chaque accès permet de voir et de faire. Une personne reçoit l’accès de son service quand elle est ajoutée dans Personnel ; le responsable informatique le change dans Comptes."
        icon={<ShieldCheck />}
        bodyClassName="p-0 md:p-0"
      >
        <AccessMatrix />
      </Panel>
    </PageStack>
  );
}
