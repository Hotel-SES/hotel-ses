"use client";

import { useId, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, Pencil, RotateCcw, Trash2, Wrench } from "lucide-react";
import type { LinkedRequest, Reclamation, Staff } from "@/utils/roomsData";
import { DetailFrame, type DetailFrameKind } from "@/components/features/detail/DetailFrame";
import { LinkedRequests } from "@/components/features/detail/LinkedRequests";
import { RequestForm } from "@/components/features/detail/RequestForm";
import { TicketTrail } from "@/components/features/detail/TicketTrail";
import { DeadlineBadge } from "@/components/features/DeadlineBadge";
import { Line, Lines, Section } from "@/components/features/PageParts";
import { EmptyState } from "@/components/features/Panel";
import { RequestPhotos } from "@/components/features/RequestPhotos";
import { PriorityBadge } from "@/components/features/StatusBadges";
import { ResolveForm } from "@/components/features/ResolveForm";
import { InterventionForm } from "@/components/features/work/ReportFault";
import { useProblems, useServices } from "@/components/app/HotelLists";
import { useRights } from "@/components/app/RightsProvider";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { createRapidReclamation } from "@/app/actions";
import { useHotelState } from "@/hooks/useHotelState";
import { useNow } from "@/hooks/useNow";
import { useTicketMutations } from "@/hooks/useTicketMutations";
import { avatarSrc } from "@/lib/avatar";
import { formatIncidentDate } from "@/lib/format";
import { can } from "@/lib/permissions";
import { kindWords, requestKind } from "@/lib/request-kinds";
import { REOPEN_DAYS, TICKET_PRIORITY, TICKET_STATUS, deadlineBy, deadlineState, reopenable, roomNameOf, roomNumberOf } from "@/lib/tickets";
import { FAULT_SERVICE } from "@/lib/workspaces";

const NO_ROOMS: never[] = [];

/** Closes the request: Back from the modal, the list from the full page. */
function useClose(frame: DetailFrameKind) {
  const router = useRouter();
  return () => (frame === "sheet" ? router.back() : router.push("/requests"));
}

/**
 * One request at /requests/<id>: a modal over the list (`frame="sheet"`, closed with
 * Back) or a full page after a refresh or from a link. It opens to read, with the next
 * step as a button; « Modifier » (`requests.edit`) puts the form in its place. A save or
 * delete applies only if the request is still as shown (useTicketMutations, lib/server/clash.ts).
 */
export function RequestDetailView({ ticket, staff, linked, frame }: { ticket: Reclamation; staff: Staff[]; linked: LinkedRequest[]; frame: DetailFrameKind }) {
  const rights = useRights();
  const formId = useId();
  const p = useHotelState({ rooms: NO_ROOMS, reclamations: useMemo(() => [ticket], [ticket]) });
  const { editTicket, deleteTicket, reopen, acknowledge, resolve } = useTicketMutations(p);
  const close = useClose(frame);
  // The request as it was when « Modifier » was pressed: the form keeps that draft while live
  // updates refresh `ticket`, so this is what a save says it saw. A colleague's change
  // meanwhile then refuses the save instead of being overwritten.
  const [editing, setEditing] = useState<Reclamation | null>(null);
  const [creating, setCreating] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const andClose = (action: () => void) => () => {
    action();
    close();
  };
  const isOpen = ticket.status !== "RESOLVED";
  const mayEdit = can(rights, "requests.edit");
  const mayResolve = can(rights, "requests.resolve");
  const isComplaint = requestKind(ticket.department) === "complaint";
  const words = kindWords(ticket.department);
  const name = `${words.label} n° ${ticket.id}`;
  const room = roomNumberOf(ticket);
  const roomId = ticket.room_id;

  if (creating && roomId !== null)
    return (
      <DetailFrame
        frame={frame}
        view="intervention"
        title="Nouvelle intervention"
        description={`Chambre ${room} · réclamation n° ${ticket.id}`}
        onClose={close}
        footer={
          <Button variant="outline" size="touch" onClick={() => setCreating(false)} leftIcon={<ArrowLeft className="size-4" aria-hidden />}>
            Retour à la réclamation
          </Button>
        }
      >
        <InterventionForm
          from={ticket}
          send={async (input) => {
            const res = await createRapidReclamation({ roomId, department: FAULT_SERVICE, complaintId: ticket.id, ...input });
            if (res.success) {
              setCreating(false);
              p.flash("success", "Intervention envoyée à la maintenance.");
            }
            return res;
          }}
        />
      </DetailFrame>
    );

  if (resolving)
    return (
      <DetailFrame
        frame={frame}
        view="resolve"
        title="Marquer comme résolue"
        description={`${roomNameOf(ticket)} · ${name}`}
        onClose={close}
        footer={
          <Button variant="outline" size="touch" onClick={() => setResolving(false)} leftIcon={<ArrowLeft className="size-4" aria-hidden />}>
            Retour
          </Button>
        }
      >
        <ResolveForm department={ticket.department} pending={p.isPending} onResolve={(note) => andClose(() => resolve(ticket.id, note))()} />
      </DetailFrame>
    );

  if (editing)
    return (
      <DetailFrame
        frame={frame}
        view="form"
        title={`Modifier ${words.the}`}
        description={`N° ${ticket.id} · ${roomNameOf(ticket).toLowerCase()}`}
        onClose={close}
        footer={
          <>
            <Button variant="outline" size="touch" onClick={() => setEditing(null)}>
              Annuler
            </Button>
            <Button type="submit" form={formId} size="touch" isLoading={p.isPending} loadingText="Enregistrement">
              Enregistrer
            </Button>
          </>
        }
      >
        <RequestForm
          id={formId}
          ticket={editing}
          staff={staff}
          onSave={(input, assignee) => {
            editTicket(editing, input, assignee);
            close();
          }}
        />
      </DetailFrame>
    );

  const actions: ReactNode[] = [
    isOpen && mayResolve && (
      <Button key="resolve" variant="success" size="lg" disabled={p.isPending} onClick={() => setResolving(true)} leftIcon={<Check className="size-4" aria-hidden />}>
        Marquer comme résolue
      </Button>
    ),
    ticket.status === "OPEN" && can(rights, "requests.acknowledge") && (
      <Button key="take" variant="secondary" size="lg" disabled={p.isPending} onClick={andClose(() => acknowledge(ticket.id))}>
        Prendre en charge
      </Button>
    ),
    isOpen && isComplaint && roomId !== null && can(rights, "requests.create") && (
      <Button key="intervention" variant="outline" size="lg" onClick={() => setCreating(true)} leftIcon={<Wrench className="size-4" aria-hidden />}>
        Créer une intervention
      </Button>
    ),
  ].filter(Boolean);

  return (
    <DetailFrame
      frame={frame}
      view="details"
      wide
      title={name}
      description={TICKET_STATUS[ticket.status]?.label ?? ticket.status}
      onClose={close}
      footer={
        !mayEdit ? undefined : deleting ? (
          <>
            <Button variant="outline" size="touch" onClick={() => setDeleting(false)}>
              Annuler
            </Button>
            <Button variant="destructive" size="touch" disabled={p.isPending} onClick={andClose(() => deleteTicket(ticket))} leftIcon={<Trash2 className="size-4" aria-hidden />}>
              Oui, supprimer
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" size="touch" className="text-danger hover:text-danger" onClick={() => setDeleting(true)} leftIcon={<Trash2 className="size-4" aria-hidden />}>
              Supprimer
            </Button>
            <Button variant="outline" size="touch" onClick={() => setEditing(ticket)} leftIcon={<Pencil className="size-4" aria-hidden />}>
              Modifier
            </Button>
          </>
        )
      }
    >
      <div className="flex flex-col gap-5">
        <RequestHead ticket={ticket} room={room} />
        {actions.length > 0 && <div className="flex flex-col gap-2 sm:flex-row sm:[&>*]:flex-1 [&>*]:justify-center">{actions}</div>}
        {mayResolve && <Reopen ticket={ticket} pending={p.isPending} onReopen={andClose(() => reopen(ticket.id))} />}
        <div className="grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2">
          <RequestFacts ticket={ticket} staff={staff} />
          <div className="flex min-w-0 flex-col gap-5">
            <TicketTrail ticket={ticket} />
            <LinkedRequests title={isComplaint ? "Interventions" : "Réclamation du client"} requests={linked} />
          </div>
        </div>
      </div>
    </DetailFrame>
  );
}

/** The room, how long is left, the problem and what was said about it. */
function RequestHead({ ticket, room }: { ticket: Reclamation; room: string }) {
  return (
    <div>
      <div className="flex items-center justify-between gap-2">
        <p className="text-4xl font-semibold leading-none tabular-nums tracking-tight">
          {ticket.room && <span className="sr-only">Chambre </span>}
          {room}
        </p>
        <span className="flex flex-wrap justify-end gap-1.5">
          {ticket.priority !== "STANDARD" && <PriorityBadge priority={ticket.priority} />}
          <DeadlineBadge ticket={ticket} />
        </span>
      </div>
      <p className="mt-2.5 text-lg font-semibold tracking-tight">{useProblems().label(ticket)}</p>
      {ticket.description && <p className="whitespace-pre-line text-sm text-fg-secondary">{ticket.description}</p>}
    </div>
  );
}

/** Who has it, its service, its priority and deadline, its photos. */
function RequestFacts({ ticket, staff }: { ticket: Reclamation; staff: readonly Staff[] }) {
  const now = useNow();
  const services = useServices();
  const person = ticket.assigned_to;
  const onShift = staff.find((s) => s.id === ticket.assigned_staff_id)?.shift_status === "ON_SHIFT";
  const deadline = deadlineState(ticket, now) && ticket.sla_deadline ? ` · à résoudre ${deadlineBy(ticket.sla_deadline, now)}` : "";
  return (
    <Section title="Détails">
      <Lines>
        {person ? (
          <Line lead={<Avatar src={avatarSrc(person)} name={person.full_name} size="md" />} title={person.full_name} detail={`Assignée à${onShift ? " · en service" : ""}`} />
        ) : (
          <Line title="Non assignée" detail="Personne ne l’a encore prise" />
        )}
        <Line title={services.name(ticket.department)} detail="Service" />
        <Line title={TICKET_PRIORITY[ticket.priority]?.label ?? ticket.priority} detail={`Priorité${deadline}`} />
        {ticket.source === "review" && <Line title="Avis client" detail="Source" />}
        <li className="px-1 py-2.5">
          <RequestPhotos requestId={ticket.id} />
        </li>
      </Lines>
    </Section>
  );
}

/** « Rouvrir », in two steps, while a resolved request can still be reopened. */
function Reopen({ ticket, pending, onReopen }: { ticket: Reclamation; pending: boolean; onReopen: () => void }) {
  const [asked, setAsked] = useState(false);
  if (!reopenable(ticket)) return null;
  const resolved = formatIncidentDate(ticket.resolved_at);
  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border bg-surface p-4 sm:flex-row sm:items-center">
      <p className="min-w-0 flex-1 text-sm text-fg-secondary">
        {asked
          ? "Elle revient « À prendre » dans son service, qui est prévenu."
          : `Résolue ${resolved.relative.toLowerCase()}, ${resolved.time}. Le problème est revenu ? Rouvrez-la (jusqu’à ${REOPEN_DAYS} jours).`}
      </p>
      <Button
        variant={asked ? "primary" : "outline"}
        size="touch"
        disabled={pending}
        onClick={() => (asked ? onReopen() : setAsked(true))}
        leftIcon={<RotateCcw className="size-4" aria-hidden />}
        className="justify-center"
      >
        {asked ? "Confirmer : rouvrir" : "Rouvrir"}
      </Button>
    </div>
  );
}

/**
 * A request that was deleted, where it was open (a colleague deleted it meanwhile) or
 * linked: says so, in the same frame, instead of the 404 page meant for wrong links.
 */
export function RequestGone({ frame }: { frame: DetailFrameKind }) {
  const close = useClose(frame);
  return (
    <DetailFrame
      frame={frame}
      view="gone"
      title="Supprimée"
      onClose={close}
      footer={
        frame === "sheet" ? (
          <Button variant="secondary" size="touch" leftIcon={<ArrowLeft className="size-4" aria-hidden />} onClick={close}>
            Retour à la liste
          </Button>
        ) : undefined
      }
    >
      <EmptyState icon={<Trash2 />} title="Supprimée entre-temps" description="Quelqu’un l’a supprimée. Rien d’autre n’a changé." />
    </DetailFrame>
  );
}
