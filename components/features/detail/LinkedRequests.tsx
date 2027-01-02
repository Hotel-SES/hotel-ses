"use client";

import type { LinkedRequest } from "@/utils/roomsData";
import { Line, Lines, Section } from "@/components/features/PageParts";
import { TicketStatusBadge } from "@/components/features/StatusBadges";
import { PhotoThumbs } from "@/components/features/RequestPhotos";
import { useProblems } from "@/components/app/HotelLists";
import { kindWords } from "@/lib/request-kinds";

export function LinkedRequests({ title, requests }: { title: string; requests: readonly LinkedRequest[] }) {
  const catalog = useProblems();
  if (!requests.length) return null;
  return (
    <Section title={title}>
      <Lines>
        {requests.map((r) => (
          <Line key={r.id} href={`/requests/${r.id}`} title={catalog.label(r)} detail={`${kindWords(r.department).label} n° ${r.id}`} trailing={<><PhotoThumbs photos={r.photos} max={2} /><TicketStatusBadge status={r.status} /></>} chevron />
        ))}
      </Lines>
    </Section>
  );
}
