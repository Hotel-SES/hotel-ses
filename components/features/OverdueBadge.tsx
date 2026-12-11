"use client";

import { Clock } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useNow } from "@/hooks/useNow";
import { lateFor, minutesLate } from "@/lib/tickets";
import type { Reclamation } from "@/utils/roomsData";

/** « En retard · 2 h » on an open request past its deadline; nothing otherwise. */
export function OverdueBadge({ ticket }: { ticket: Pick<Reclamation, "status" | "sla_deadline"> }) {
  const late = minutesLate(ticket, useNow());
  if (late == null) return null;
  return (
    <Badge tone="danger" className="whitespace-nowrap" title="Pas encore résolue dans le délai de sa priorité">
      <Clock className="size-3" aria-hidden />
      En retard · {lateFor(late)}
    </Badge>
  );
}
