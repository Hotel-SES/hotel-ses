"use client";

import { useState } from "react";
import { Check, Minus } from "lucide-react";
import { ToneBadge } from "@/components/features/StatusBadges";
import { SelectField } from "@/components/features/Filters";
import { ACCESS_LEVEL_LABEL, SECTIONS, accessLevel, capabilityLabel, type AccessLevel } from "@/lib/access";
import { can } from "@/lib/permissions";
import { ROLES, ROLE_BADGE, ROLE_LABEL, type Role } from "@/lib/roles";
import type { Tone } from "@/lib/rooms";
import { cn } from "@/lib/utils";

const LEVEL_TONE: Record<AccessLevel, Tone> = { none: "neutral", view: "info", partial: "warning", full: "success" };
const LEVEL_DOT: Record<AccessLevel, string> = {
  none: "border border-fg-subtle",
  view: "bg-info",
  partial: "bg-warning",
  full: "bg-success",
};
/** Column heads when the table is narrow: every role still fits. */
const ROLE_SHORT: Record<Role, string> = {
  reception: "Réc.",
  rh: "RH",
  gm: "Dir.",
  maintenance: "Tech.",
  housekeeping: "Gouv.",
  staff: "Emp.",
  it: "IT",
  marketing: "Mkt",
  admin: "Admin",
};
const LEVELS: AccessLevel[] = ["full", "partial", "view", "none"];

/**
 * What each role can see and do, section by section, read from the rules the app
 * enforces (lib/permissions.ts). It never scrolls sideways; its layout follows the
 * width of its own box (container queries), not the window's:
 * - wide (61rem and more): every role, its name and each section's level in words.
 *   Measured: the longest role name is 76px and a level 71px, so a role column needs
 *   84px with its padding; nine of them beside a 13rem first column take 61rem;
 * - medium (42 to 61rem): every role, short names, the level as a coloured dot with a key;
 * - narrow (a phone): one role at a time, chosen above the table.
 */
export function AccessMatrix() {
  const [picked, setPicked] = useState<Role>(ROLES[0]);
  // a role's cells: always shown from medium up; on a phone only for the picked role
  const roleCell = (role: Role) => (role === picked ? "" : "hidden @2xl:table-cell");

  return (
    <div className="@container">
      <div className="border-b border-border px-4 py-3 @2xl:hidden md:px-5">
        <SelectField label="Accès affiché" value={picked} onChange={setPicked} options={ROLES.map((role) => ({ value: role, label: ROLE_LABEL[role] }))} />
      </div>
      <ul className="hidden flex-wrap gap-x-4 gap-y-1 border-b border-border px-4 py-2.5 text-xs text-fg-muted @2xl:flex @min-[61rem]:hidden md:px-5" aria-label="Légende">
        {LEVELS.map((level) => (
          <li key={level} className="flex items-center gap-1.5">
            <span className={cn("size-2.5 rounded-full", LEVEL_DOT[level])} aria-hidden />
            {ACCESS_LEVEL_LABEL[level]}
          </li>
        ))}
      </ul>

      <table className="w-full border-collapse text-sm @2xl:table-fixed">
        <thead>
          <tr className="border-b border-border text-left text-xs text-fg-muted">
            <th scope="col" className="px-4 py-2.5 font-medium @2xl:w-52 @6xl:w-[17rem] md:px-5">
              Rubrique et action
            </th>
            {ROLES.map((role) => (
              <th key={role} scope="col" className={cn("px-1 py-2.5 text-center font-medium", roleCell(role))} title={ROLE_LABEL[role]}>
                <span aria-hidden className="@2xl:hidden @min-[61rem]:inline">{ROLE_BADGE[role].code}</span>
                <span aria-hidden className="hidden @2xl:inline @min-[61rem]:hidden">{ROLE_SHORT[role]}</span>
                <span className="sr-only">{ROLE_LABEL[role]}</span>
              </th>
            ))}
          </tr>
        </thead>
        {SECTIONS.map((section) => (
          <tbody key={section.id} className="border-b border-border last:border-b-0">
            <tr className="bg-surface-hover">
              <th scope="rowgroup" className="px-4 py-2.5 text-left font-semibold text-fg md:px-5">
                {section.label}
              </th>
              {ROLES.map((role) => {
                const level = accessLevel(role, section);
                return (
                  <td key={role} className={cn("px-1 py-2.5 text-center", roleCell(role))} title={`${ROLE_LABEL[role]} : ${ACCESS_LEVEL_LABEL[level]}`}>
                    <span className="@2xl:hidden @min-[61rem]:inline">
                      <ToneBadge tone={LEVEL_TONE[level]} dot={false}>
                        {ACCESS_LEVEL_LABEL[level]}
                      </ToneBadge>
                    </span>
                    <span className={cn("mx-auto hidden size-2.5 rounded-full @2xl:block @min-[61rem]:hidden", LEVEL_DOT[level])} aria-hidden />
                    {/* the dot's words, for screen readers (the badge is hidden in this layout) */}
                    <span className="sr-only hidden @2xl:inline @min-[61rem]:hidden">{ACCESS_LEVEL_LABEL[level]}</span>
                  </td>
                );
              })}
            </tr>
            {section.capabilities.map((capability) => (
              <tr key={capability} className="border-t border-border-subtle">
                <th scope="row" className="px-4 py-2 text-left font-normal text-fg-secondary md:px-5">
                  {capabilityLabel(capability)}
                </th>
                {ROLES.map((role) => {
                  const allowed = can(role, capability);
                  return (
                    <td key={role} className={cn("px-1 py-2 text-center", roleCell(role))}>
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
  );
}
