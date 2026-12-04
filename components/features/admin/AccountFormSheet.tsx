"use client";

import { useId, useMemo, useState } from "react";
import { AtSign, Save } from "lucide-react";
import type { Account } from "@/lib/server/accounts";
import { ResponsiveSheet, SheetActions } from "@/components/app/ResponsiveSheet";
import { Button } from "@/components/ui/button";
import { Field, Select, TextInput } from "@/components/features/Forms";
import { normalizeUsername } from "@/lib/accounts";
import { ROLES, ROLE_LABEL, type Role } from "@/lib/roles";
import { INPUT_ICON } from "@/lib/styles";

export type AccountFormInput = { username: string; role: Role; isSupervisor: boolean };

const TEAM_ROLES: readonly Role[] = ["maintenance", "housekeeping"];

/**
 * An account's sign-in: its username and access. People are added in Personnel (HR),
 * where the access follows from their service; this is where the IT manager and the
 * admin change it (Direction, RH, IT, admin…) or rename the username. Records point to
 * the employee's number, so a new username only changes what the person types to sign
 * in. Render with `key={account.id}`.
 */
export function AccountFormSheet({
  open,
  onOpenChange,
  account,
  canMakeAdmin,
  pending,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  account: Account | null;
  /** Only an administrator gives the administrator access. */
  canMakeAdmin: boolean;
  pending: boolean;
  onSubmit: (input: AccountFormInput) => Promise<boolean>;
}) {
  const id = useId();
  const [username, setUsername] = useState(account?.username ?? "");
  const [role, setRole] = useState<Role>(account?.role ?? "staff");
  const [isSupervisor, setIsSupervisor] = useState(account?.is_supervisor ?? false);
  const teamRole = TEAM_ROLES.includes(role);

  const roleOptions = useMemo(
    () => ROLES.filter((r) => r !== "admin" || canMakeAdmin || account?.role === "admin").map((r) => ({ value: r, label: ROLE_LABEL[r] })),
    [canMakeAdmin, account?.role]
  );

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Modifier l’accès"
      description={`Compte de ${account?.display_name ?? ""}. Le nom, le service et la fonction se modifient dans Personnel.`}
      footer={
        <SheetActions onCancel={() => onOpenChange(false)}>
          <Button type="submit" form={`${id}-form`} variant="primary" isLoading={pending} loadingText="Enregistrement" leftIcon={<Save className="size-4" aria-hidden />} className="justify-center">
            Enregistrer
          </Button>
        </SheetActions>
      }
    >
      <form
        id={`${id}-form`}
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          await onSubmit({ username: normalizeUsername(username), role, isSupervisor: teamRole && isSupervisor });
        }}
      >
        <Field label="Identifiant" htmlFor={`${id}-username`} hint="Modifiable. La personne se connectera avec le nouvel identifiant ; son mot de passe et son historique ne changent pas.">
          <div className="relative">
            <AtSign className={INPUT_ICON} aria-hidden />
            <TextInput
              id={`${id}-username`}
              required
              autoComplete="off"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="prenom.nom"
              value={username}
              onChange={(e) => setUsername(e.target.value.toLowerCase())}
              className="pl-9"
            />
          </div>
        </Field>
        <Field label="Accès" htmlFor={`${id}-role`} hint="Les pages ouvertes à la connexion et les actions permises (voir Droits d’accès).">
          <Select id={`${id}-role`} value={role} options={roleOptions} onChange={setRole} />
        </Field>
        {teamRole && (
          <label htmlFor={`${id}-lead`} className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3">
            <input id={`${id}-lead`} type="checkbox" checked={isSupervisor} onChange={(e) => setIsSupervisor(e.target.checked)} className="focus-ring mt-0.5 size-5 shrink-0 rounded border-border-strong accent-brand" />
            <span className="min-w-0">
              <span className="block text-sm font-medium text-fg">Responsable d’équipe</span>
              <span className="block text-sm text-fg-muted">
                Voit toutes les demandes de son service et peut les prendre en charge ou les résoudre pour le compte d’un collègue. Son nom reste enregistré à chaque fois.
              </span>
            </span>
          </label>
        )}
      </form>
    </ResponsiveSheet>
  );
}
