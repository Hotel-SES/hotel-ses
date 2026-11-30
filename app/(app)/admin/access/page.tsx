import type { Metadata } from "next";
import { Check, Minus, ShieldCheck } from "lucide-react";
import { Panel, PageStack } from "@/components/features/Panel";
import { ToneBadge } from "@/components/features/StatusBadges";
import { ACCESS_LEVEL_LABEL, SECTIONS, accessLevel, capabilityLabel, type AccessLevel } from "@/lib/access";
import { can } from "@/lib/permissions";
import { ROLES, ROLE_BADGE, ROLE_LABEL } from "@/lib/roles";
import type { Tone } from "@/lib/rooms";
import { requireRoute } from "@/lib/server/session";

export const metadata: Metadata = { title: "Droits d’accès · Hotel SES" };

const LEVEL_TONE: Record<AccessLevel, Tone> = { none: "neutral", view: "info", partial: "warning", full: "success" };

/**
 * What each role can see and do, section by section. Read-only: the table is drawn
 * from the rules the app enforces (lib/permissions.ts), so it cannot say something
 * else than what happens.
 */
export default async function AccessPage() {
  await requireRoute("/admin/access");
  return (
    <PageStack>
      <Panel
        title="Droits d’accès"
        description="Ce que chaque rôle peut voir et faire. Les droits suivent le rôle : pour changer ceux d’une personne, changez son rôle dans Comptes."
        icon={<ShieldCheck />}
        bodyClassName="p-0 md:p-0"
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[36rem] border-collapse text-sm">
            <thead>
              <tr className="border-b border-border text-left text-xs text-fg-muted">
                <th scope="col" className="sticky left-0 z-10 bg-surface px-4 py-2.5 font-medium md:px-5">
                  Rubrique et action
                </th>
                {ROLES.map((role) => (
                  <th key={role} scope="col" className="w-28 px-3 py-2.5 text-center font-medium" title={ROLE_LABEL[role]}>
                    <span aria-hidden>{ROLE_BADGE[role].code}</span>
                    <span className="sr-only">{ROLE_LABEL[role]}</span>
                  </th>
                ))}
              </tr>
            </thead>
            {SECTIONS.map((section) => (
              <tbody key={section.id} className="border-b border-border last:border-b-0">
                <tr>
                  <th scope="rowgroup" className="sticky left-0 z-10 bg-surface-hover px-4 py-2.5 text-left font-semibold text-fg md:px-5">
                    {section.label}
                  </th>
                  {ROLES.map((role) => {
                    const level = accessLevel(role, section);
                    return (
                      <td key={role} className="bg-surface-hover px-3 py-2.5 text-center">
                        <ToneBadge tone={LEVEL_TONE[level]} dot={false}>
                          {ACCESS_LEVEL_LABEL[level]}
                        </ToneBadge>
                      </td>
                    );
                  })}
                </tr>
                {section.capabilities.map((capability) => (
                  <tr key={capability} className="border-t border-border-subtle">
                    <th scope="row" className="sticky left-0 z-10 bg-surface px-4 py-2 text-left font-normal text-fg-secondary md:px-5">
                      {capabilityLabel(capability)}
                    </th>
                    {ROLES.map((role) => {
                      const allowed = can(role, capability);
                      return (
                        <td key={role} className="px-3 py-2 text-center">
                          {allowed ? <Check className="mx-auto size-4 text-success" aria-hidden /> : <Minus className="mx-auto size-4 text-fg-subtle" aria-hidden />}
                          <span className="sr-only">{allowed ? "Oui" : "Non"}</span>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            ))}
          </table>
        </div>
      </Panel>
    </PageStack>
  );
}
