"use client";

import type { LinkedRequest } from "@/utils/roomsData";
import { Line, Lines, Section } from "@/components/features/PageParts";
import { TicketStatusBadge } from "@/components/features/StatusBadges";
import { useProblems } from "@/components/app/HotelLists";
import { kindWords } from "@/lib/request-kinds";

/** A réclamation's interventions, or the réclamation an intervention answers. */
export function LinkedRequests({ title, requests }: { title: string; requests: readonly LinkedRequest[] }) {
  const catalog = useProblems();
  if (!requests.length) return null;
  return (
    <Section title={title}>
      <Lines>
        {requests.map((r) => (
          <Line key={r.id} href={`/requests/${r.id}`} title={catalog.label(r)} detail={`${kindWords(r.department).label} n° ${r.id}`} trailing={<TicketStatusBadge status={r.status} />} chevron />
        ))}
      </Lines>
    </Section>
  );
}
