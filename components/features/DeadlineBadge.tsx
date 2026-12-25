"use client";

import { Clock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useNow } from "@/hooks/useNow";
import { deadlineState, lateFor } from "@/lib/tickets";
import type { Reclamation } from "@/utils/roomsData";

type DeadlineTicket = Pick<Reclamation, "status" | "sla_deadline" | "created_at" | "reopened_at">;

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
