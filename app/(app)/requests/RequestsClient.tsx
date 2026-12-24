"use client";

import { useCallback, useMemo } from "react";
import { CircleCheck, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useRouter } from "next/navigation";
import type { Department, Reclamation } from "@/utils/roomsData";
import { useTicketActions } from "@/components/features/TicketActions";
import { TicketsView } from "@/components/features/views/TicketsView";
import { useHotelState } from "@/hooks/useHotelState";
import { useTicketMutations } from "@/hooks/useTicketMutations";
import { can } from "@/lib/permissions";
import { useRights } from "@/components/app/RightsProvider";
import { departmentLabel } from "@/lib/format";
import type { RequestKind } from "@/lib/request-kinds";
import { ROLE_BADGE, type Role } from "@/lib/roles";

const NO_ROOMS: never[] = [];

/** The requests list; the role's buttons follow its permissions, a request opens at /requests/<id>. */
export function RequestsClient({ role, kind, tickets, departments }: { role: Role; kind?: RequestKind; tickets: Reclamation[]; departments: Department[] }) {
  const rights = useRights();
  const router = useRouter();
  const p = useHotelState({ rooms: NO_ROOMS, reclamations: tickets });
  const mutations = useTicketMutations(p, ROLE_BADGE[role].code);
  const actions = useTicketActions({
    pending: p.isPending,
    onAcknowledge: can(rights, "requests.acknowledge") ? mutations.acknowledge : undefined,
    onResolve: can(rights, "requests.resolve") ? mutations.resolve : undefined,
  });

  const names = useMemo(() => new Map(departments.map((d) => [d.code, d.name])), [departments]);
  const departmentName = useCallback((code: string) => names.get(code) ?? departmentLabel(code), [names]);
  const codes = useMemo(() => departments.map((d) => d.code), [departments]);
  const open = useCallback((t: Reclamation) => router.push(`/requests/${t.id}`, { scroll: false }), [router]);

  // the selected requests: take them in charge or resolve them in one go (with « Annuler »)
  const mayTake = can(rights, "requests.acknowledge");
  const mayResolve = can(rights, "requests.resolve");
  const { bulkAcknowledge, bulkResolve } = mutations;
  const pending = p.isPending;
  const bulkActions = useCallback(
    (ids: number[], clear: () => void) => (
      <>
        {mayTake && (
          <Button size="sm" variant="secondary" disabled={pending} onClick={() => {
              bulkAcknowledge(ids);
              clear();
            }} leftIcon={<Eye className="size-4" aria-hidden />}>
            Prendre en charge
          </Button>
        )}
        {mayResolve && (
          <Button size="sm" variant="success" disabled={pending} onClick={() => {
              bulkResolve(ids);
              clear();
            }} leftIcon={<CircleCheck className="size-4" aria-hidden />}>
            Résoudre
          </Button>
        )}
      </>
    ),
    [mayTake, mayResolve, pending, bulkAcknowledge, bulkResolve]
  );

  return (
    <TicketsView
      kind={kind}
      tickets={p.tickets}
      actions={actions}
      departments={codes}
      departmentName={departmentName}
      onOpenTicket={open}
      canEdit={can(rights, "requests.edit")}
      bulkActions={mayTake || mayResolve ? bulkActions : undefined}
    />
  );
}
