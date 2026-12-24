"use client";

import { INPUT_ICON } from "@/lib/styles";
import { useId, useState } from "react";
import { proposeUsername } from "@/lib/accounts";
import { ROLE_LABEL, type Role } from "@/lib/roles";
import { EyeOff, KeyRound, Phone, Save, ShieldCheck, UserPlus } from "lucide-react";
import type { Staff } from "@/utils/roomsData";
import { ResponsiveSheet, SheetActions } from "@/components/app/ResponsiveSheet";
import { Button } from "@/components/ui/button";
import { Field, Select, TextInput } from "@/components/features/Forms";
import { chefOf, staffDepartment, type NewStaffInput } from "./staff";
import { useJobs, useServices } from "@/components/app/HotelLists";

/**
 * Create or edit an employee record: one form for both. Pass `member` to edit it.
 * The service comes first, then one of its fonctions (« Configuration »); the fonction
 * gives the access, shown read-only. « Administrateur » is offered to an administrator
 * only. Creating a person also creates their account: the form shows the username and
 * access it will get before anything is saved.
 * Owns its form state (typing never re-renders the portal); render it with
 * `key={member?.id ?? "new"}` so each record opens with its own values.
 */
export function StaffFormSheet({
  open,
  onOpenChange,
  member,
  isAdmin,
  staff,
  takenUsernames,
  team,
  pending,
  onSubmit,
  onAnonymize,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The employee being edited; null or omitted to create one. */
  member?: Staff | null;
  /** The person filling the form is an administrator: they may give the « Administrateur » fonction. */
  isAdmin: boolean;
  /** Everyone, to say whom a new chef replaces. */
  staff: readonly Staff[];
  /** Usernames in use, to preview the one a new person gets (the server decides). */
  takenUsernames?: readonly string[];
  /** Filled by a chef for their own service: the service is set, only fonctions with this access, no chef. */
  team?: { department: string; role: Role };
  pending: boolean;
  onSubmit: (input: NewStaffInput) => Promise<boolean>;
  /** Edit mode: anonymise the record (asks for confirmation). */
  onAnonymize?: (member: Staff) => void;
}) {
  const id = useId();
  const editing = Boolean(member);
  const [fullName, setFullName] = useState(member?.full_name ?? "");
  const jobs = useJobs();
  const services = useServices();
  const serviceOptions = services.staffOptions(member ? staffDepartment(member) : undefined);
  const [department, setDepartment] = useState(team?.department ?? (member ? staffDepartment(member) : (serviceOptions[0]?.value ?? "")));
  // the service's fonctions; « Administrateur » for an administrator only; an employee
  // keeps their own (archived, or of another service) while it stays chosen
  const keep = member && staffDepartment(member) === department ? member.role : undefined;
  const jobOptions = jobs.of(department, keep).filter((o) => isAdmin || o.value === keep || jobs.access(o.value) !== "admin").filter((o) => !team || jobs.access(o.value) === team.role);
  const [chosenRole, setRole] = useState(member?.role ?? "");
  const role = jobOptions.some((o) => o.value === chosenRole) ? chosenRole : (jobOptions[0]?.value ?? "");
  const access = jobs.access(role);
  const accessText = member && role === member.role ? (member.app_role && member.app_role in ROLE_LABEL ? ROLE_LABEL[member.app_role as keyof typeof ROLE_LABEL] : "inchangé") : access ? ROLE_LABEL[access] : "—";
  const [phone, setPhone] = useState(member?.phone_number ?? "");
  const [chef, setChef] = useState(member?.is_supervisor === true);
  const currentChef = chefOf(staff, department);
  const replaced = chef && currentChef && currentChef.id !== member?.id ? currentChef : undefined;
  // chef of one service only: another service starts unticked
  const changeDepartment = (code: string) => {
    setDepartment(code);
    setChef(Boolean(member?.is_supervisor && staffDepartment(member) === code));
  };
  const username = editing || !takenUsernames ? "" : proposeUsername(fullName, takenUsernames);

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title={editing ? "Modifier la fiche" : "Ajouter un employé"}
      description={
        editing ? `Mettez à jour les informations de ${member?.full_name}.` : "La fiche et le compte de connexion de la personne sont créés ensemble. Elle commence en service."
      }
      footer={
        <SheetActions onCancel={() => onOpenChange(false)}>
          <Button
            type="submit"
            form={`${id}-form`}
            variant="primary"
            isLoading={pending}
            loadingText="Enregistrement"
            leftIcon={editing ? <Save className="size-4" aria-hidden /> : <UserPlus className="size-4" aria-hidden />}
            className="justify-center"
          >
            {editing ? "Enregistrer" : "Ajouter l’employé"}
          </Button>
        </SheetActions>
      }
    >
      <form
        id={`${id}-form`}
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          const name = fullName.trim();
          if (!name || !role) return;
          const ok = await onSubmit({ full_name: name, role, department, phone_number: phone.trim() || undefined, is_supervisor: chef });
          if (ok && !editing) {
            setFullName("");
            setPhone("");
            setChef(false);
          }
        }}
      >
        <Field label="Nom complet" htmlFor={`${id}-name`}>
          <TextInput id={`${id}-name`} required autoComplete="off" placeholder="ex. Sami Ben Ali" value={fullName} onChange={(e) => setFullName(e.target.value)} />
        </Field>
        <div className={team ? "contents" : "grid grid-cols-1 gap-4 sm:grid-cols-2"}>
          {!team && (
            <Field label="Service" htmlFor={`${id}-dept`}>
              <Select id={`${id}-dept`} value={department} options={serviceOptions} onChange={changeDepartment} />
            </Field>
          )}
          <Field label="Fonction" htmlFor={`${id}-role`} hint={jobOptions.length ? undefined : "Aucune fonction dans ce service : ajoutez-en une dans Configuration."}>
            <Select id={`${id}-role`} value={role} options={jobOptions} onChange={setRole} disabled={!jobOptions.length} />
          </Field>
        </div>
        <p className="-mt-1 flex items-center gap-2 text-sm text-fg-secondary" aria-live="polite">
          <ShieldCheck className="size-4 shrink-0 text-fg-muted" aria-hidden />
          <span>
            Accès : <span className="font-medium text-fg">{accessText}</span>
            {member && role !== member.role && access && <span className="text-fg-muted"> (celui de la nouvelle fonction)</span>}
          </span>
        </p>
        <Field label="Numéro de téléphone" htmlFor={`${id}-phone`} hint="Facultatif">
          <div className="relative">
            <Phone className={INPUT_ICON} aria-hidden />
            <TextInput id={`${id}-phone`} type="tel" placeholder="+216 20 123 456" value={phone} onChange={(e) => setPhone(e.target.value)} className="pl-9" />
          </div>
        </Field>
        {!team && (
          <label htmlFor={`${id}-chef`} className="flex cursor-pointer items-start gap-3 rounded-lg border border-border p-3">
            <input id={`${id}-chef`} type="checkbox" checked={chef} onChange={(e) => setChef(e.target.checked)} className="focus-ring mt-0.5 size-5 shrink-0 rounded border-border-strong accent-brand" />
            <span className="min-w-0">
              <span className="block text-sm font-medium text-fg">Chef de service</span>
              <span className="block text-sm text-fg-muted">
                Un seul par service. Fait l’emploi du temps, voit toutes les requêtes du service et les confie à l’équipe.
              </span>
              {replaced && (
                <span role="status" className="mt-1 block text-sm font-medium text-warning">
                  Remplace {replaced.full_name}, qui ne sera plus chef.
                </span>
              )}
            </span>
          </label>
        )}
        {!editing && (
          <div className="flex gap-3 rounded-lg border border-border bg-surface-raised p-3.5" aria-live="polite">
            <KeyRound className="mt-0.5 size-4 shrink-0 text-fg-muted" aria-hidden />
            <div className="min-w-0 text-sm">
              <p className="font-medium text-fg">Compte de connexion</p>
              <dl className="mt-1.5 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
                <dt className="text-fg-muted">Identifiant</dt>
                <dd className="truncate font-mono text-fg">{username || "d’après le nom"}</dd>
                <dt className="text-fg-muted">Accès</dt>
                <dd className="text-fg">{accessText}</dd>
              </dl>
              <p className="mt-2 text-xs text-fg-muted">Un mot de passe temporaire s’affiche ensuite, à remettre à la personne. L’accès vient de la fonction ; le responsable informatique peut le changer pour une personne (Comptes).</p>
            </div>
          </div>
        )}
        {member && onAnonymize && (
          <div className="mt-2 flex flex-col gap-3 rounded-lg border border-border p-3.5 sm:flex-row sm:items-center sm:justify-between">
            <div className="min-w-0">
              <p className="text-sm font-medium text-fg">Anonymiser la fiche</p>
              <p className="text-xs text-fg-muted">Pour un ancien collaborateur : efface son nom et son téléphone, garde l’historique.</p>
            </div>
            <Button type="button" variant="destructive" size="touch" onClick={() => onAnonymize(member)} disabled={pending} leftIcon={<EyeOff className="size-4" aria-hidden />} className="shrink-0 justify-center">
              Anonymiser
            </Button>
          </div>
        )}
      </form>
    </ResponsiveSheet>
  );
}
