"use client";

import type { ReactNode } from "react";
import { Card } from "@/components/features/PageParts";
import { DeadlineBadge } from "@/components/features/DeadlineBadge";
import { PriorityBadge } from "@/components/features/StatusBadges";
import { NotesPreview } from "@/components/features/RequestNotes";
import { PhotoThumbs } from "@/components/features/RequestPhotos";
import { useProblems } from "@/components/app/HotelLists";
import { roomNameOf, roomNumberOf } from "@/lib/tickets";
import type { Reclamation } from "@/utils/roomsData";

export function RequestCard({ ticket, onOpen, person, pressed, footer }: { ticket: Reclamation; onOpen?: (ticket: Reclamation) => void; person?: string; pressed?: boolean; footer?: ReactNode }) {
  const problem = useProblems().label(ticket);
  const room = roomNumberOf(ticket);
  return (
    <Card label={`${roomNameOf(ticket)}, ${problem}${pressed === undefined ? " : détails" : ""}`} onClick={onOpen && (() => onOpen(ticket))} pressed={pressed} footer={footer}>
      <span className="flex items-center justify-between gap-2">
        <span className="text-3xl font-semibold leading-none tabular-nums tracking-tight">{room}</span>
        <span className="flex flex-wrap justify-end gap-1.5">
          {ticket.priority !== "STANDARD" && <PriorityBadge priority={ticket.priority} />}
          <DeadlineBadge ticket={ticket} />
        </span>
      </span>
      <span className="mt-2 block font-medium">{problem}</span>
      {ticket.description && <span className="mt-0.5 line-clamp-2 text-sm text-fg-muted">{ticket.description}</span>}
      {person && <span className="mt-1.5 block text-sm text-fg-secondary">{person}</span>}
      <NotesPreview notes={ticket.notes} className="mt-2" />
      <PhotoThumbs photos={ticket.photos} className="mt-2" />
    </Card>
  );
}
