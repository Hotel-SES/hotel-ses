"use client";

import { useState } from "react";
import { KeyRound, UserPlus } from "lucide-react";
import { addTeamMember, renewTeamPassword } from "@/app/team-actions";
import { ResponsiveSheet } from "@/components/app/ResponsiveSheet";
import { useJobs } from "@/components/app/HotelLists";
import { TemporaryPasswordSheet, type HandOver } from "@/components/features/admin/TemporaryPasswordSheet";
import { StaffFormSheet } from "@/components/features/hr/StaffFormSheet";
import { ChefBadge } from "@/components/features/StatusBadges";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { useActions } from "@/hooks/useActions";
import { avatarSrc } from "@/lib/avatar";
import type { Role } from "@/lib/roles";
import type { TeamMember } from "@/lib/server/workspace";
import { mayRenewPassword } from "@/lib/workspaces";

/** The accounts of a service, for its chef: who is in it, a new password for one of them, a new person. */
export function TeamAccountsSheet({ open, onOpenChange, department, role, team, staffId }: { open: boolean; onOpenChange: (open: boolean) => void; department: string; role: Role; team: TeamMember[]; staffId: number | null }) {
  const jobs = useJobs();
  const { runForResult, refused, isPending } = useActions();
  const [adding, setAdding] = useState(false);
  /** The person whose « Nouveau mot de passe » asks for a second click. */
  const [confirming, setConfirming] = useState<number | null>(null);
  const [credentials, setCredentials] = useState<HandOver | null>(null);

  const close = (isOpen: boolean) => {
    setConfirming(null);
    onOpenChange(isOpen);
  };
  const handOver = (data: { fullName: string; username: string; temporaryPassword: string; expiresAt: string }) =>
    setCredentials({ fullName: data.fullName, username: data.username, password: data.temporaryPassword, expiresAt: data.expiresAt });

  const renew = (member: TeamMember) =>
    runForResult(async () => {
      const res = await renewTeamPassword(department, member.id);
      if (!res.success) {
        refused(res, res.error || "Impossible de changer le mot de passe.");
        return false;
      }
      close(false);
      handOver(res.data);
      return true;
    });

  return (
    <>
      <ResponsiveSheet open={open} onOpenChange={close} title="Comptes de l’équipe" description="Les personnes du service. Pour un départ ou un changement de service, voyez les RH.">
        <Button
          variant="primary"
          size="touch"
          className="mb-3 w-full justify-center"
          onClick={() => {
            close(false);
            setAdding(true);
          }}
          leftIcon={<UserPlus className="size-4" aria-hidden />}
        >
          Ajouter un employé
        </Button>
        <ul className="flex flex-col divide-y divide-border">
          {team.map((member) => (
            <li key={member.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 py-3">
              <Avatar src={avatarSrc({ username: member.username, staffId: member.id })} name={member.full_name} size="md" />
              <span className="min-w-0 flex-1">
                <span className="flex min-w-0 items-center gap-2 text-sm font-medium text-fg">
                  <span className="truncate">
                    {member.full_name}
                    {member.id === staffId && " (vous)"}
                  </span>
                  {member.is_supervisor && <ChefBadge />}
                </span>
                <span className="block truncate text-xs text-fg-muted">
                  <span className="font-mono">{member.username}</span> · {jobs.label(member.role)}
                </span>
              </span>
              {mayRenewPassword(member, { role, staffId }) &&
                (confirming === member.id ? (
                  <Button variant="primary" size="touch" className="w-full justify-center" isLoading={isPending} loadingText="Un instant" onClick={() => renew(member)}>
                    Confirmer : nouveau mot de passe
                  </Button>
                ) : (
                  <Button variant="outline" size="touch" className="px-3" disabled={isPending} onClick={() => setConfirming(member.id)} aria-label={`Nouveau mot de passe pour ${member.full_name}`} title="Nouveau mot de passe">
                    <KeyRound className="size-4" aria-hidden />
                  </Button>
                ))}
            </li>
          ))}
        </ul>
      </ResponsiveSheet>
      <StaffFormSheet
        open={adding}
        onOpenChange={setAdding}
        isAdmin={false}
        staff={[]}
        team={{ department, role }}
        pending={isPending}
        onSubmit={(input) =>
          runForResult(async () => {
            const res = await addTeamMember(department, { full_name: input.full_name, role: input.role, phone_number: input.phone_number });
            if (!res.success) {
              refused(res, res.error || "Impossible d’ajouter la personne.");
              return false;
            }
            setAdding(false);
            handOver(res.data);
            return true;
          })
        }
      />
      <TemporaryPasswordSheet credentials={credentials} onClose={() => setCredentials(null)} />
    </>
  );
}
