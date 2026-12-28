"use client";

import { useCallback, useMemo, useState } from "react";
import { CircleCheck, Eye } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useRouter } from "next/navigation";
import type { Department, Reclamation } from "@/utils/roomsData";
import { ResponsiveSheet } from "@/components/app/ResponsiveSheet";
import { ResolveForm } from "@/components/features/ResolveForm";
import { TicketsView } from "@/components/features/views/TicketsView";
import { useHotelState } from "@/hooks/useHotelState";
import { useTicketMutations } from "@/hooks/useTicketMutations";
import { can } from "@/lib/permissions";
import { useRights } from "@/components/app/RightsProvider";
import { departmentLabel } from "@/lib/format";
import type { RequestKind } from "@/lib/request-kinds";

const NO_ROOMS: never[] = [];

/** The requests list; the role's buttons follow its permissions, a request opens at /requests/<id>. */
export function RequestsClient({ kind, tickets, departments }: { kind?: RequestKind; tickets: Reclamation[]; departments: Department[] }) {
  const rights = useRights();
  const router = useRouter();
  const p = useHotelState({ rooms: NO_ROOMS, reclamations: tickets });
  const mutations = useTicketMutations(p);
  const names = useMemo(() => new Map(departments.map((d) => [d.code, d.name])), [departments]);
  const departmentName = useCallback((code: string) => names.get(code) ?? departmentLabel(code), [names]);
  const codes = useMemo(() => departments.map((d) => d.code), [departments]);
  const open = useCallback((t: Reclamation) => router.push(`/requests/${t.id}`, { scroll: false }), [router]);

  // the selected requests: take them in charge or resolve them in one go (with « Annuler »)
  const mayTake = can(rights, "requests.acknowledge");
  const mayResolve = can(rights, "requests.resolve");
  const { bulkAcknowledge, bulkResolve } = mutations;
  const pending = p.isPending;
  /** The selection waiting for its note, and how to empty it. */
  const [resolving, setResolving] = useState<{ ids: number[]; clear: () => void } | null>(null);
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
          <Button size="sm" variant="success" disabled={pending} onClick={() => setResolving({ ids, clear })} leftIcon={<CircleCheck className="size-4" aria-hidden />}>
            Marquer comme résolues
          </Button>
        )}
      </>
    ),
    [mayTake, mayResolve, pending, bulkAcknowledge]
  );

  const first = resolving && p.tickets.find((t) => t.id === resolving.ids[0]);

  return (
    <>
      <TicketsView
        kind={kind}
        tickets={p.tickets}
        departments={codes}
        departmentName={departmentName}
        onOpenTicket={open}
        bulkActions={mayTake || mayResolve ? bulkActions : undefined}
      />
      <ResponsiveSheet open={resolving !== null} onOpenChange={(isOpen) => !isOpen && setResolving(null)} title="Marquer comme résolues" description={resolving && resolving.ids.length > 1 ? "La même note pour toutes." : undefined}>
        {resolving && first && (
          <ResolveForm
            department={first.department}
            count={resolving.ids.length}
            pending={pending}
            onResolve={(note) => {
              bulkResolve(resolving.ids, note);
              resolving.clear();
              setResolving(null);
            }}
          />
        )}
      </ResponsiveSheet>
    </>
  );
}
