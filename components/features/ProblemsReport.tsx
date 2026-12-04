"use client";

import { memo, useMemo } from "react";
import Link from "next/link";
import { ChevronRight, CircleHelp, Repeat } from "lucide-react";
import type { Reclamation } from "@/utils/roomsData";
import { EmptyState, Panel } from "@/components/features/Panel";
import { ProblemBars, type ProblemBar } from "@/components/features/RoomDetail";
import { hotelDay } from "@/lib/analytics";
import { formatDay } from "@/lib/calendar";
import { plural } from "@/lib/format";
import { OTHER_PROBLEM, OTHER_PROBLEM_LABEL, countProblems } from "@/lib/problems";

/** How many problems the ranking shows. */
const TOP = 8;

/** The requests behind a problem over the period, on /requests. */
export function requestsFor(key: string, period: { from: string; to: string }): string {
  return `/requests?${new URLSearchParams({ problem: key, from: period.from, to: period.to }).toString()}`;
}

/**
 * Analyses: what was reported over the period. The most reported problems, each
 * « Autre » name on its own; then every « Autre » name, the problems the list does not
 * have yet. Each line opens the requests behind it.
 */
export const ProblemsReport = memo(function ProblemsReport({
  tickets,
  period,
  departmentName,
}: {
  /** The requests received over the period. */
  tickets: readonly Reclamation[];
  period: { from: string; to: string };
  departmentName: (code: string) => string;
}) {
  const counts = useMemo(() => countProblems(tickets), [tickets]);
  const top: ProblemBar[] = useMemo(
    () => counts.slice(0, TOP).map((c) => ({ ...c, percentage: tickets.length ? (c.count / tickets.length) * 100 : 0 })),
    [counts, tickets.length]
  );
  const others = useMemo(() => counts.filter((c) => c.category === OTHER_PROBLEM), [counts]);
  const otherTotal = others.reduce((n, c) => n + c.count, 0);

  return (
    <div className="grid grid-cols-1 gap-4 md:gap-6 xl:grid-cols-2 print:grid-cols-2">
      <Panel
        title="Problèmes les plus signalés"
        description={`Sur ${plural(tickets.length, "demande")} reçue${tickets.length > 1 ? "s" : ""}. Chaque « ${OTHER_PROBLEM_LABEL} » compte à part, sous son nom.`}
        icon={<Repeat />}
      >
        {top.length ? <ProblemBars problems={top} href={(p) => requestsFor(p.key, period)} /> : <EmptyState icon={<Repeat />} title="Aucune demande sur cette période" />}
      </Panel>

      <Panel
        title={`Problèmes hors liste (« ${OTHER_PROBLEM_LABEL} »)`}
        description={
          others.length
            ? `${plural(others.length, "problème")} que la liste ne prévoit pas, sur ${plural(otherTotal, "demande")}. S’il revient souvent, il peut être ajouté à la liste.`
            : "Ce que la réception signale sous « Autre », avec ses mots."
        }
        icon={<CircleHelp />}
      >
        {others.length ? (
          <ul className="-mx-2 flex flex-col">
            {others.map((c) => (
              <li key={c.key}>
                <Link
                  href={requestsFor(c.key, period)}
                  className="flex min-h-12 items-center gap-3 rounded-lg px-2 py-2 outline-none transition-colors hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-ring"
                >
                  <span className="min-w-0 flex-1">
                    {/* one line on screen (the whole name on hover); on paper, the whole name */}
                    <span className="block truncate text-sm print:whitespace-normal" title={c.other_problem ?? undefined}>
                      {c.other_problem}
                    </span>
                    <span className="block truncate text-xs text-fg-muted print:whitespace-normal">
                      {c.departments.map(departmentName).join(", ")}
                      {c.lastAt && ` · dernière le ${formatDay(hotelDay(c.lastAt))}`}
                    </span>
                  </span>
                  <span className="shrink-0 text-sm tabular-nums text-fg-secondary">{c.count}×</span>
                  <ChevronRight className="size-4 shrink-0 text-fg-muted" aria-hidden />
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <EmptyState icon={<CircleHelp />} title={`Aucun problème « ${OTHER_PROBLEM_LABEL} » sur cette période`} description="Tout ce qui a été signalé figurait dans la liste." />
        )}
      </Panel>
    </div>
  );
});
