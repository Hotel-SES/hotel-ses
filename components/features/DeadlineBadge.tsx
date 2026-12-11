"use client";

import { Clock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useNow } from "@/hooks/useNow";
import { deadlineBy, deadlineState, lateFor } from "@/lib/tickets";
import type { Reclamation } from "@/utils/roomsData";

type DeadlineTicket = Pick<Reclamation, "status" | "sla_deadline" | "created_at" | "reopened_at">;

/** On a request's page: the badge and when it must be resolved, while it is open. */
export function DeadlineLine({ ticket }: { ticket: DeadlineTicket }) {
  const now = useNow();
  if (!deadlineState(ticket, now) || !ticket.sla_deadline) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-surface-hover/50 p-3">
      <DeadlineBadge ticket={ticket} />
      <p className="text-sm text-fg-secondary">À résoudre {deadlineBy(ticket.sla_deadline, now)}</p>
    </div>
  );
}

/** « Reste 3 h », « Reste 12 min » (amber, near the end), then « En retard · 2 h » (red), on an open request. */
export function DeadlineBadge({ ticket }: { ticket: DeadlineTicket }) {
  const state = deadlineState(ticket, useNow());
  if (!state) return null;
  const late = state.kind === "late";
  return (
    <Badge
      tone={late ? "danger" : state.kind === "soon" ? "warning" : "neutral"}
      className="whitespace-nowrap"
      title={late ? "Pas encore résolue dans le délai de sa priorité" : "Temps restant pour la résoudre, selon sa priorité"}
    >
      <Clock className="size-3" aria-hidden />
      {late ? `En retard · ${lateFor(state.minutesLate)}` : `Reste ${lateFor(Math.max(1, state.minutesLeft))}`}
    </Badge>
  );
}
