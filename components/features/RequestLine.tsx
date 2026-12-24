"use client";

import type { Reclamation } from "@/utils/roomsData";
import { DeadlineBadge } from "@/components/features/DeadlineBadge";
import { TicketStatusBadge } from "@/components/features/StatusBadges";
import { useProblems } from "@/components/app/HotelLists";
import { formatIncidentDate } from "@/lib/format";
import { kindWords } from "@/lib/request-kinds";
import { isOpenTicket, isUrgentOpenTicket, TICKET_PRIORITY, TICKET_STATUS } from "@/lib/tickets";

/** One request on one line, for a phone: the room, the problem, where it stands. A tap opens it. */
export function RequestLine({ ticket, onOpen, showKind = false }: { ticket: Reclamation; onOpen: (ticket: Reclamation) => void; showKind?: boolean }) {
  const catalog = useProblems();
  const open = isOpenTicket(ticket);
  const about = [
    showKind && kindWords(ticket.department).label,
    !open ? formatIncidentDate(ticket.resolved_at).relative : ticket.assigned_to ? `${TICKET_STATUS[ticket.status].label} · ${ticket.assigned_to.full_name}` : "À prendre",
  ].filter(Boolean);
  return (
    <li>
      <button type="button" onClick={() => onOpen(ticket)} className="focus-ring flex min-h-14 w-full items-center gap-3 rounded-lg py-2.5 text-left transition-colors hover:bg-surface-hover">
        <span className="w-14 shrink-0 text-xl font-semibold tabular-nums tracking-tight">{ticket.room?.room_number ?? ticket.room_id}</span>
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-medium">{catalog.label(ticket)}</span>
          <span className="block truncate text-xs text-fg-muted">
            {isUrgentOpenTicket(ticket) && <span className="font-medium text-danger">{TICKET_PRIORITY[ticket.priority].label} · </span>}
            {about.join(" · ")}
          </span>
        </span>
        {open ? <DeadlineBadge ticket={ticket} /> : <TicketStatusBadge status={ticket.status} />}
      </button>
    </li>
  );
}
