"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Trash2 } from "lucide-react";
import type { LinkedRequest, Reclamation, Staff } from "@/utils/roomsData";
import { TicketEditSheet } from "@/components/features/TicketEditSheet";
import { LinkedRequests } from "@/components/features/detail/LinkedRequests";
import { InterventionForm } from "@/components/features/work/ReportFault";
import { ResponsiveSheet } from "@/components/app/ResponsiveSheet";
import { EmptyState } from "@/components/features/Panel";
import { Button } from "@/components/ui/button";
import { createRapidReclamation } from "@/app/actions";
import { useActions } from "@/hooks/useActions";
import { useHotelState } from "@/hooks/useHotelState";
import { useTicketMutations } from "@/hooks/useTicketMutations";
import { can } from "@/lib/permissions";
import { requestKind } from "@/lib/request-kinds";
import { FAULT_SERVICE } from "@/lib/workspaces";
import { useRights } from "@/components/app/RightsProvider";

const NO_ROOMS: never[] = [];

/** Closes the request: Back from the modal, the list from the full page. */
function useClose(frame: "sheet" | "page") {
  const router = useRouter();
  return () => (frame === "sheet" ? router.back() : router.push("/requests"));
}

/**
 * One request at /requests/<id>: a modal over the list (`frame="sheet"`, closed with
 * Back) or a full page after a refresh or from a link. Editable with `requests.edit`,
 * read-only otherwise. A save or delete applies only if the request is still as shown
 * (useTicketMutations, lib/server/clash.ts).
 */
export function RequestDetailView({ ticket, staff, linked, frame }: { ticket: Reclamation; staff: Staff[]; linked: LinkedRequest[]; frame: "sheet" | "page" }) {
  const rights = useRights();
  const p = useHotelState({ rooms: NO_ROOMS, reclamations: useMemo(() => [ticket], [ticket]) });
  const { editTicket, deleteTicket, reopen, acknowledge, resolve } = useTicketMutations(p);
  const close = useClose(frame);
  // The request as the form showed it when it opened: its fields keep that draft while live
  // updates refresh `ticket`, so this, not `ticket`, is what a save or delete says it saw.
  // A colleague's change meanwhile then refuses the save instead of being overwritten.
  const [opened] = useState(ticket);
  const mayTake = can(rights, "requests.acknowledge") && ticket.status === "OPEN";
  const mayResolve = can(rights, "requests.resolve");
  const andClose = (action: () => void) => {
    action();
    close();
  };
  const { flash } = useActions();
  const [creating, setCreating] = useState(false);
  const canCreate = can(rights, "requests.create") && requestKind(ticket.department) === "complaint" && ticket.status !== "RESOLVED";

  return (
    <TicketEditSheet
      key={ticket.id}
      frame={frame}
      ticket={ticket}
      open
      onOpenChange={(open) => !open && close()}
      staff={staff}
      pending={p.isPending}
      links={
        <>
          {ticket.status !== "RESOLVED" && (mayTake || mayResolve) && (
            <div className="flex flex-col gap-2 sm:flex-row sm:[&>*]:flex-1">
              {mayTake && (
                <Button variant="secondary" size="lg" className="justify-center" disabled={p.isPending} onClick={() => andClose(() => acknowledge(ticket.id))}>
                  Prendre en charge
                </Button>
              )}
              {mayResolve && (
                <Button variant="success" size="lg" className="justify-center" disabled={p.isPending} onClick={() => andClose(() => resolve(ticket.id))}>
                  Marquer comme résolue
                </Button>
              )}
            </div>
          )}
          <LinkedRequests requests={linked} onCreate={canCreate ? () => setCreating(true) : undefined} />
        </>
      }
      replaced={
        creating
          ? {
              title: "Nouvelle intervention",
              description: `Chambre ${ticket.room?.room_number ?? ticket.room_id} · réclamation n° ${ticket.id}`,
              body: (
                <InterventionForm
                  from={ticket}
                  send={async (input) => {
                    const res = await createRapidReclamation({ roomId: ticket.room_id, department: FAULT_SERVICE, complaintId: ticket.id, ...input });
                    if (res.success) {
                      setCreating(false);
                      flash("success", "Intervention envoyée à la maintenance.");
                    }
                    return res;
                  }}
                />
              ),
              footer: (
                <Button variant="outline" size="touch" className="w-full justify-center sm:w-auto" onClick={() => setCreating(false)} leftIcon={<ArrowLeft className="size-4" aria-hidden />}>
                  Retour à la réclamation
                </Button>
              ),
            }
          : null
      }
      readOnly={!can(rights, "requests.edit")}
      onReopen={
        can(rights, "requests.resolve")
          ? () => {
              reopen(opened.id);
              close();
            }
          : undefined
      }
      onSave={(input, assignee) => {
        editTicket(opened, input, assignee);
        close();
      }}
      onDelete={() => {
        deleteTicket(opened);
        close();
      }}
    />
  );
}

/**
 * A request that was deleted, where it was open (a colleague deleted it meanwhile) or
 * linked: says so, in the same frame, instead of the 404 page meant for wrong links.
 */
export function RequestGone({ frame }: { frame: "sheet" | "page" }) {
  const close = useClose(frame);
  const body = <EmptyState icon={<Trash2 />} title="Supprimée entre-temps" description="Quelqu’un l’a supprimée. Rien d’autre n’a changé." />;
  const back = (
    <Button variant="secondary" size="touch" className="w-full sm:w-auto" leftIcon={<ArrowLeft className="size-4" aria-hidden />} onClick={close}>
      Retour à la liste
    </Button>
  );

  if (frame === "page")
    return (
      <section className="mx-auto flex w-full max-w-2xl flex-col items-center gap-2 rounded-xl border border-border bg-surface p-4 shadow-card md:p-6" aria-label="Supprimée">
        {body}
        {back}
      </section>
    );

  return (
    <ResponsiveSheet open onOpenChange={(open) => !open && close()} title="Supprimée" footer={back}>
      {body}
    </ResponsiveSheet>
  );
}
