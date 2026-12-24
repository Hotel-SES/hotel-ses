"use client";

import Link from "next/link";
import { ChevronRight, Wrench } from "lucide-react";
import type { LinkedRequest } from "@/utils/roomsData";
import { Button } from "@/components/ui/button";
import { TicketStatusBadge } from "@/components/features/StatusBadges";
import { useProblems } from "@/components/app/HotelLists";
import { kindWords } from "@/lib/request-kinds";

/** A réclamation's interventions, or the réclamation an intervention answers; `onCreate` adds « Créer une intervention ». */
export function LinkedRequests({ requests, onCreate }: { requests: readonly LinkedRequest[]; onCreate?: () => void }) {
  const catalog = useProblems();
  if (!requests.length && !onCreate) return null;
  return (
    <section aria-label="Interventions et réclamation liées" className="flex flex-col gap-2">
      {requests.map((r) => (
        <Link key={r.id} href={`/requests/${r.id}`} className="focus-ring flex min-h-12 items-center gap-3 rounded-lg border border-border bg-surface-hover/50 px-3 py-2 transition-colors hover:bg-surface-hover">
          <span className="min-w-0 flex-1">
            <span className="block text-xs text-fg-muted">
              {kindWords(r.department).label} n° {r.id}
            </span>
            <span className="block truncate text-sm font-medium">{catalog.label(r)}</span>
          </span>
          <TicketStatusBadge status={r.status} />
          <ChevronRight className="size-4 shrink-0 text-fg-muted" aria-hidden />
        </Link>
      ))}
      {onCreate && (
        <Button type="button" variant="outline" size="touch" onClick={onCreate} leftIcon={<Wrench className="size-4" aria-hidden />} className="w-full justify-center">
          Créer une intervention
        </Button>
      )}
    </section>
  );
}
