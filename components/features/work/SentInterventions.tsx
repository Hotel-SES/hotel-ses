"use client";

import { Wrench } from "lucide-react";
import type { Reclamation } from "@/utils/roomsData";
import { EmptyState } from "@/components/features/Panel";
import { TicketStatusBadge } from "@/components/features/StatusBadges";
import { RequestPhotosDisclosure } from "@/components/features/RequestPhotos";
import { useProblems } from "@/components/app/HotelLists";
import { categoryIcon } from "@/lib/icons";
import { formatIncidentDate } from "@/lib/format";

/** The interventions someone of housekeeping sent to maintenance, and where each stands. Read-only: maintenance does them. */
export function SentInterventions({ tickets }: { tickets: readonly Reclamation[] }) {
  const catalog = useProblems();
  if (!tickets.length)
    return <EmptyState icon={<Wrench />} title="Aucune intervention envoyée" description="« Nouvelle intervention » signale à la maintenance ce qui est en panne dans une chambre. Vous suivez ici où elle en est." />;
  return (
    <ul className="flex flex-col gap-3">
      {tickets.map((ticket) => {
        const Icon = categoryIcon(ticket.category);
        const at = formatIncidentDate(ticket.status === "RESOLVED" ? ticket.resolved_at : ticket.created_at);
        const by = ticket.status === "RESOLVED" ? ticket.resolved_by?.full_name : ticket.assigned_to?.full_name;
        return (
          <li key={ticket.id} className="flex items-start gap-2.5 rounded-xl border border-border bg-surface p-3 shadow-card sm:gap-3 sm:p-4">
            <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface-hover text-fg-muted sm:size-10">
              <Icon className="size-4 sm:size-5" aria-hidden />
            </span>
            <div className="min-w-0 flex-1">
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="text-base font-semibold tracking-tight">Chambre {ticket.room?.room_number ?? "?"}</span>
                <TicketStatusBadge status={ticket.status} />
              </p>
              <p className="mt-0.5 text-sm text-fg-secondary">{catalog.label(ticket)}</p>
              {ticket.description && <p className="mt-2 text-sm text-fg">{ticket.description}</p>}
              <p className="mt-1 text-sm text-fg-muted">
                {ticket.status === "RESOLVED" ? "Résolue" : "Envoyée"} {at.relative.toLowerCase()}, {at.time}
                {by ? ` · ${by}` : ""}
              </p>
              <RequestPhotosDisclosure requestId={ticket.id} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
