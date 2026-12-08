"use client";

import { useState } from "react";
import { Check, Lock, Minus, Pencil, RotateCcw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ResponsiveSheet, SheetActions } from "@/components/app/ResponsiveSheet";
import { ToneBadge } from "@/components/features/StatusBadges";
import { SelectField } from "@/components/features/Filters";
import { setRoleRights } from "@/app/access-actions";
import { useActions } from "@/hooks/useActions";
import { ACCESS_LEVEL_LABEL, SECTIONS, accessLevel, capabilityLabel, isEditableCapability, withRight, withoutRight, type AccessLevel } from "@/lib/access";
import { plural } from "@/lib/format";
import { CAPABILITIES, defaultCapabilities, type Capability, type Rights } from "@/lib/permissions";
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

/** The roles whose rights are stored and edited: every one but the admin's. */
type EditableRole = Exclude<Role, "admin">;
export type RoleRights = Record<EditableRole, readonly Capability[]>;
const EDITABLE_ROLES = ROLES.filter((r): r is EditableRole => r !== "admin");

const sameRights = (a: readonly Capability[], b: readonly Capability[]) => a.length === b.length && a.every((c) => b.includes(c));
/** The capabilities in page order (sets compare and list in the same order everywhere). */
const inOrder = (caps: readonly Capability[]) => CAPABILITIES.filter((c) => caps.includes(c));

/**
 * What each role can see and do, section by section, from the rights stored in the
 * database (role_capabilities), which the app and the database's own rules both read.
 * The admin (access.manage) edits them: « Modifier », tick or untick, « Enregistrer »
 * shows every change and how many accounts it reaches before saving. A right that needs
 * another one brings it along, and taking one away takes what needs it (lib/access.ts
 * REQUIRES). The admin's column is fixed: the admin has everything.
 *
 * It never scrolls sideways; its layout follows the width of its own box (container
 * queries), not the window's:
 * - wide (61rem and more): every role, its name and each section's level in words.
 *   Measured: the longest role name is 76px and a level 71px, so a role column needs
 *   84px with its padding; nine of them beside a 13rem first column take 61rem;
 * - medium (42 to 61rem): every role, short names, the level as a coloured dot with a key;
 * - narrow (a phone): one role at a time, chosen above the table.
 */
export function AccessMatrix({ saved, accounts, editable }: { saved: RoleRights; accounts: Partial<Record<Role, number>>; editable: boolean }) {
  const actions = useActions();
  const [picked, setPicked] = useState<Role>(ROLES[0]);
  /** The rights being edited; null when only reading. */
  const [draft, setDraft] = useState<RoleRights | null>(null);
  /** The saved rights the edit started from: what each save says it saw (lib/server/clash.ts). */
  const [base, setBase] = useState<RoleRights | null>(null);
  /** What the last tick also changed, said once (« … demande aussi … »). */
  const [hint, setHint] = useState("");
  const [confirming, setConfirming] = useState(false);

  const shown = draft ?? saved;
  // changes are counted and listed against the rights the edit started from, the ones the admin saw
  const from = base ?? saved;
  const rightsOf = (role: Role): Rights => ({ role, capabilities: role === "admin" ? CAPABILITIES : shown[role] });
  const changed = EDITABLE_ROLES.filter((role) => !sameRights(shown[role], from[role]));
  // a role's cells: always shown from medium up; on a phone only for the picked role
  const roleCell = (role: Role) => (role === picked ? "" : "hidden @2xl:table-cell");

  const toggle = (role: EditableRole, capability: Capability, on: boolean) => {
    if (!draft) return;
    const before = draft[role];
    const after = on ? withRight(before, capability) : withoutRight(before, capability);
    const also = (on ? after.filter((c) => !before.includes(c)) : before.filter((c) => !after.includes(c))).filter((c) => c !== capability);
    setDraft({ ...draft, [role]: after });
    setHint(
      also.length
        ? on
          ? `« ${capabilityLabel(capability)} » demande aussi : ${also.map(capabilityLabel).join(", ")}. Coché aussi pour ${ROLE_LABEL[role]}.`
          : `${also.map(capabilityLabel).join(", ")} : décoché aussi pour ${ROLE_LABEL[role]}, car demande « ${capabilityLabel(capability)} ».`
        : ""
    );
  };

  const stopEditing = () => {
    setDraft(null);
    setBase(null);
    setHint("");
  };

  const save = () =>
    actions.run(async () => {
      for (const role of changed) {
        const res = await setRoleRights(role, [...shown[role]], [...from[role]]);
        if (!res.success) {
          setConfirming(false);
          // another admin changed this access first: the edit was made on rights that no
          // longer exist, so it is dropped and `refused` loads the current rights (accesses
          // saved before this one in the loop stay saved)
          if ("stale" in res) stopEditing();
          return actions.refused(res, `${ROLE_LABEL[role]} : ${res.error || "les droits n’ont pas été enregistrés."}`);
        }
      }
      actions.flash("success", changed.length > 1 ? "Droits enregistrés. Ils s’appliquent à la prochaine page ouverte par chacun." : `${ROLE_LABEL[changed[0]]} : droits enregistrés. Ils s’appliquent à la prochaine page ouverte par chacun.`);
      setConfirming(false);
      stopEditing();
    });

  return (
    <div className="@container">
      {editable && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-2 border-b border-border px-card py-3">
          {draft ? (
            <>
              <p className="mr-auto min-w-0 text-sm text-fg-secondary" aria-live="polite">
                {hint || (changed.length ? `${plural(changed.length, "accès modifié", "accès modifiés")}, pas encore enregistré${changed.length > 1 ? "s" : ""}.` : "Cochez ce que chaque accès permet. L’administrateur garde tout.")}
              </p>
              <Button
                variant="outline"
                size="touch"
                disabled={actions.isPending}
                onClick={stopEditing}
              >
                Annuler
              </Button>
              <Button variant="primary" size="touch" disabled={!changed.length || actions.isPending} onClick={() => setConfirming(true)}>
                Enregistrer
              </Button>
            </>
          ) : (
            <>
              <p className="mr-auto min-w-0 text-sm text-fg-secondary">Les changements s’appliquent à la prochaine page ouverte par chacun.</p>
              <Button
                variant="secondary"
                size="touch"
                leftIcon={<Pencil className="size-4" aria-hidden />}
                onClick={() => {
                  setDraft(saved);
                  setBase(saved);
                }}
              >
                Modifier
              </Button>
            </>
          )}
        </div>
      )}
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
              <th key={role} scope="col" className={cn("px-1 py-2.5 text-center font-medium", roleCell(role), changed.includes(role as EditableRole) && "text-brand")} title={ROLE_LABEL[role]}>
                <span aria-hidden className="@2xl:hidden @min-[61rem]:inline">{ROLE_BADGE[role].code}</span>
                <span aria-hidden className="hidden @2xl:inline @min-[61rem]:hidden">{ROLE_SHORT[role]}</span>
                <span className="sr-only">{ROLE_LABEL[role]}</span>
              </th>
            ))}
          </tr>
        </thead>
        {SECTIONS.map((section) => (
          <tbody key={section.id} className="border-b border-border">
            <tr className="bg-surface-hover">
              <th scope="rowgroup" className="px-4 py-2.5 text-left font-semibold text-fg md:px-5">
                {section.label}
              </th>
              {ROLES.map((role) => {
                const level = accessLevel(rightsOf(role), section);
                return (
                  <td key={role} className={cn("px-1 py-2.5 text-center", roleCell(role))} title={`${ROLE_LABEL[role]} : ${ACCESS_LEVEL_LABEL[level]}`}>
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
                  const allowed = role === "admin" || shown[role].includes(capability);
                  const fixed = role === "admin" || !isEditableCapability(capability);
                  return (
                    <td key={role} className={cn("px-1 py-1 text-center", roleCell(role))}>
                      {draft ? (
                        <input
                          type="checkbox"
                          checked={allowed}
                          disabled={fixed || actions.isPending}
                          onChange={(e) => toggle(role as EditableRole, capability, e.target.checked)}
                          aria-label={`${capabilityLabel(capability)} : ${ROLE_LABEL[role]}`}
                          title={role === "admin" ? "L’administrateur a tous les droits" : fixed ? "Réservé à l’administrateur" : undefined}
                          className="focus-ring size-5 cursor-pointer rounded border-border-strong align-middle accent-brand disabled:cursor-not-allowed disabled:opacity-50"
                        />
                      ) : (
                        <>
                          {allowed ? <Check className="mx-auto size-4 text-success" aria-hidden /> : <Minus className="mx-auto size-4 text-fg-subtle" aria-hidden />}
                          <span className="sr-only">{allowed ? "Oui" : "Non"}</span>
                        </>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        ))}
        {draft && (
          <tfoot>
            <tr>
              <th scope="row" className="px-4 py-2.5 text-left font-normal text-fg-secondary md:px-5">
                Valeurs par défaut
              </th>
              {ROLES.map((role) => {
                if (role === "admin")
                  return (
                    <td key={role} className={cn("px-1 py-2.5 text-center text-fg-muted", roleCell(role))} title="L’administrateur a tous les droits">
                      <Lock className="mx-auto size-4" aria-label="L’administrateur a tous les droits" />
                    </td>
                  );
                const defaults = defaultCapabilities(role);
                const isDefault = sameRights(shown[role], defaults);
                return (
                  <td key={role} className={cn("px-1 py-1.5 text-center", roleCell(role))}>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      disabled={isDefault || actions.isPending}
                      onClick={() => {
                        setDraft({ ...draft, [role]: defaults });
                        setHint(`${ROLE_LABEL[role]} : valeurs par défaut, pas encore enregistrées.`);
                      }}
                      aria-label={`Rétablir les valeurs par défaut : ${ROLE_LABEL[role]}`}
                      title={isDefault ? "Déjà les valeurs par défaut" : "Rétablir les valeurs par défaut"}
                      className="mx-auto"
                    >
                      <RotateCcw className="size-4" aria-hidden />
                    </Button>
                  </td>
                );
              })}
            </tr>
          </tfoot>
        )}
      </table>

      <ResponsiveSheet
        open={confirming}
        onOpenChange={(open) => !open && !actions.isPending && setConfirming(false)}
        title="Enregistrer les droits ?"
        description="Chaque personne concernée les a à la prochaine page qu’elle ouvre."
        size="lg"
        footer={
          <SheetActions onCancel={() => setConfirming(false)} cancelDisabled={actions.isPending}>
            <Button variant="primary" onClick={save} isLoading={actions.isPending} loadingText="Enregistrement" className="justify-center">
              Enregistrer
            </Button>
          </SheetActions>
        }
      >
        <div className="flex flex-col gap-4">
          {changed.map((role) => {
            const added = inOrder(shown[role].filter((c) => !from[role].includes(c)));
            const removed = inOrder(from[role].filter((c) => !shown[role].includes(c)));
            return (
              <section key={role} aria-label={ROLE_LABEL[role]}>
                <h3 className="text-sm font-semibold">
                  {ROLE_LABEL[role]} <span className="font-normal text-fg-muted">· {plural(accounts[role] ?? 0, "compte")}</span>
                </h3>
                <ul className="mt-1 flex flex-col gap-0.5 text-sm">
                  {added.map((c) => (
                    <li key={c} className="flex gap-2 text-fg-secondary">
                      <span className="w-3 shrink-0 font-semibold text-success" aria-label="Ajouté :">+</span>
                      {capabilityLabel(c)}
                    </li>
                  ))}
                  {removed.map((c) => (
                    <li key={c} className="flex gap-2 text-fg-secondary">
                      <span className="w-3 shrink-0 font-semibold text-danger" aria-label="Retiré :">−</span>
                      {capabilityLabel(c)}
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      </ResponsiveSheet>
    </div>
  );
}
