"use client";

import type { Reclamation } from "@/utils/roomsData";
import { EmptyState } from "@/components/features/Panel";
import { TicketStatusBadge } from "@/components/features/StatusBadges";
import { NotesPreview } from "@/components/features/RequestNotes";
import { PhotoThumbs, RequestPhotosDisclosure } from "@/components/features/RequestPhotos";
import { useProblems } from "@/components/app/HotelLists";
import { formatIncidentDate } from "@/lib/format";

export function SentInterventions({ tickets }: { tickets: readonly Reclamation[] }) {
  const catalog = useProblems();
  if (!tickets.length)
    return <EmptyState title="Aucune intervention envoyée" description="« Nouvelle intervention » signale à la maintenance ce qui est en panne dans une chambre. Vous suivez ici où elle en est." />;
  return (
    <ul className="flex flex-col gap-3">
      {tickets.map((ticket) => {
        const at = formatIncidentDate(ticket.status === "RESOLVED" ? ticket.resolved_at : ticket.created_at);
        const by = ticket.status === "RESOLVED" ? ticket.resolved_by?.full_name : ticket.assigned_to?.full_name;
        return (
          <li key={ticket.id} className="rounded-xl border border-border bg-surface p-4 shadow-card">
            <div className="min-w-0">
              <p className="flex items-center justify-between gap-2">
                <span className="text-2xl font-semibold tabular-nums tracking-tight">{ticket.room?.room_number ?? "?"}</span>
                <TicketStatusBadge status={ticket.status} />
              </p>
              <p className="mt-1 font-medium">{catalog.label(ticket)}</p>
              {ticket.description && <p className="mt-0.5 text-sm text-fg-muted">{ticket.description}</p>}
              {ticket.resolution_note && <p className="mt-2 whitespace-pre-line text-sm">{ticket.resolution_note}</p>}
              <p className="mt-1 text-sm text-fg-muted">
                {ticket.status === "RESOLVED" ? "Résolue" : "Envoyée"} {at.relative.toLowerCase()}, {at.time}
                {by ? ` · ${by}` : ""}
              </p>
              <NotesPreview notes={ticket.notes} className="mt-2" />
              <PhotoThumbs photos={ticket.photos} className="mt-2" />
              <RequestPhotosDisclosure requestId={ticket.id} photos={ticket.photos} />
            </div>
          </li>
        );
      })}
    </ul>
  );
}
