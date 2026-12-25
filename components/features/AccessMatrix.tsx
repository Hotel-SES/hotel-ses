"use client";

import { useState } from "react";
import { Check, ChevronLeft, Minus, RotateCcw, Table2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { SelectionBar } from "@/components/ui/selection-bar";
import { Switch } from "@/components/ui/switch";
import { TabBar } from "@/components/ui/tab-bar";
import { ResponsiveSheet, SheetActions } from "@/components/app/ResponsiveSheet";
import { Line, Lines, Section, SummaryLine } from "@/components/features/PageParts";
import { setRoleRights } from "@/app/access-actions";
import { useActions } from "@/hooks/useActions";
import { SECTIONS, capabilityLabel, isEditableCapability, withRight, withoutRight } from "@/lib/access";
import { plural } from "@/lib/format";
import { CAPABILITIES, defaultCapabilities, type Capability } from "@/lib/permissions";
import { ROLES, ROLE_BADGE, ROLE_LABEL, type Role } from "@/lib/roles";

/** The roles whose rights are stored and edited: every one but the admin's. */
type EditableRole = Exclude<Role, "admin">;
export type RoleRights = Record<EditableRole, readonly Capability[]>;
const EDITABLE_ROLES = ROLES.filter((r): r is EditableRole => r !== "admin");

const sameRights = (a: readonly Capability[], b: readonly Capability[]) => a.length === b.length && a.every((c) => b.includes(c));
/** The capabilities in page order (sets compare and list in the same order everywhere). */
const inOrder = (caps: readonly Capability[]) => CAPABILITIES.filter((c) => caps.includes(c));

/**
 * What each role can see and do, one role per tab, from the rights stored in the database
 * (role_capabilities), which the app and the database's own rules both read. The admin
 * (access.manage) turns them on and off; « Enregistrer » shows every change and how many
 * accounts it reaches before saving. A right that needs another one brings it along, and
 * taking one away takes what needs it (lib/access.ts REQUIRES). The admin has everything.
 * « Comparer tous les accès » shows every role side by side.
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
  const [comparing, setComparing] = useState(false);

  const shown = draft ?? saved;
  // changes are counted and listed against the rights the edit started from, the ones the admin saw
  const from = base ?? saved;
  const changed = EDITABLE_ROLES.filter((role) => !sameRights(shown[role], from[role]));
  const toggle = (role: EditableRole, capability: Capability, on: boolean) => {
    if (!draft) setBase(saved);
    const before = shown[role];
    const after = on ? withRight(before, capability) : withoutRight(before, capability);
    const also = (on ? after.filter((c) => !before.includes(c)) : before.filter((c) => !after.includes(c))).filter((c) => c !== capability);
    setDraft({ ...shown, [role]: after });
    setHint(
      also.length
        ? on
          ? `« ${capabilityLabel(capability)} » demande aussi : ${also.map(capabilityLabel).join(", ")}. Activé aussi.`
          : `${also.map(capabilityLabel).join(", ")} : désactivé aussi, car demande « ${capabilityLabel(capability)} ».`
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

  const locked = picked === "admin";
  const defaults = locked ? null : defaultCapabilities(picked);

  return (
    <>
      <div className="flex flex-col gap-3">
        <SummaryLine
          action={
            <Button variant="outline" size="touch" aria-pressed={comparing} onClick={() => setComparing((c) => !c)} leftIcon={comparing ? <ChevronLeft className="size-4" aria-hidden /> : <Table2 className="size-4" aria-hidden />}>
              {comparing ? "Un accès à la fois" : "Comparer"}
            </Button>
          }
        >
          {comparing ? "Tous les accès" : `${ROLE_LABEL[picked]} · ${plural(accounts[picked] ?? 0, "compte")}`}
        </SummaryLine>
        {!comparing && <TabBar<Role> label="Accès" value={picked} onChange={setPicked} tabs={ROLES.map((role) => ({ id: role, label: ROLE_BADGE[role].code }))} />}
      </div>

      {comparing ? (
        <Comparison allowed={(role, capability) => role === "admin" || shown[role].includes(capability)} />
      ) : (
        <>
          {/* two columns filled one after the other: sections differ in height */}
          <div className="gap-8 lg:columns-2">
            {SECTIONS.map((section) => (
              <Section key={section.id} title={section.label} className="mb-6 break-inside-avoid">
                <Lines>
                  {section.capabilities.map((capability) => {
                    const on = locked || shown[picked].includes(capability);
                    const fixed = !editable || locked || !isEditableCapability(capability);
                    return (
                      <li key={capability}>
                        <label className="flex min-h-14 items-center justify-between gap-3 px-1 py-1.5 text-sm font-medium">
                          {capabilityLabel(capability)}
                          <Switch checked={on} disabled={fixed || actions.isPending} onCheckedChange={(next) => !locked && toggle(picked, capability, next)} />
                        </label>
                      </li>
                    );
                  })}
                </Lines>
              </Section>
            ))}
          </div>
          {editable && defaults && !sameRights(shown[picked as EditableRole], defaults) && (
            <Button
              variant="outline"
              size="lg"
              className="self-start"
              disabled={actions.isPending}
              onClick={() => {
                if (!draft) setBase(saved);
                setDraft({ ...shown, [picked]: defaults });
                setHint("");
              }}
              leftIcon={<RotateCcw className="size-4" aria-hidden />}
            >
              Rétablir les valeurs par défaut
            </Button>
          )}
        </>
      )}

      <SelectionBar count={changed.length} noun={["accès modifié", "accès modifiés"]} onClear={stopEditing} label="Droits modifiés" clearLabel="Annuler les changements" note={hint}>
        <Button variant="primary" size="touch" disabled={actions.isPending} onClick={() => setConfirming(true)} className="justify-center">
          Enregistrer
        </Button>
      </SelectionBar>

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
    </>
  );
}

/** Every role side by side: a table on a computer; on a phone, who has each right. */
function Comparison({ allowed }: { allowed: (role: Role, capability: Capability) => boolean }) {
  return (
    <>
      <div className="flex flex-col gap-6 lg:hidden">
        {SECTIONS.map((section) => (
          <Section key={section.id} title={section.label}>
            <Lines>
              {section.capabilities.map((capability) => (
                <Line key={capability} title={capabilityLabel(capability)} detail={ROLES.filter((role) => allowed(role, capability)).map((role) => ROLE_BADGE[role].code).join(", ")} />
              ))}
            </Lines>
          </Section>
        ))}
      </div>
      <table className="hidden w-full table-fixed border-collapse text-sm lg:table">
        <thead>
          <tr className="border-b border-border text-xs text-fg-muted">
            <th scope="col" className="w-56 py-2.5 text-left font-medium">
              <span className="sr-only">Action</span>
            </th>
            {ROLES.map((role) => (
              <th key={role} scope="col" className="px-0.5 py-2.5 text-center font-medium" title={ROLE_LABEL[role]}>
                <span className="block truncate">{ROLE_BADGE[role].code}</span>
              </th>
            ))}
          </tr>
        </thead>
        {SECTIONS.map((section) => (
          <tbody key={section.id}>
            <tr>
              <th scope="rowgroup" colSpan={ROLES.length + 1} className="pb-2 pt-5 text-left text-base font-semibold tracking-tight">
                {section.label}
              </th>
            </tr>
            {section.capabilities.map((capability) => (
              <tr key={capability} className="border-b border-border">
                <th scope="row" className="py-2.5 pr-3 text-left font-normal text-fg-secondary">
                  {capabilityLabel(capability)}
                </th>
                {ROLES.map((role) => (
                  <td key={role} className="px-0.5 py-2.5 text-center">
                    {allowed(role, capability) ? <Check className="mx-auto size-4 text-success" aria-hidden /> : <Minus className="mx-auto size-4 text-fg-subtle" aria-hidden />}
                    <span className="sr-only">{allowed(role, capability) ? "Oui" : "Non"}</span>
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        ))}
      </table>
    </>
  );
}
