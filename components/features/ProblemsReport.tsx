"use client";

import { memo, useMemo } from "react";
import type { Reclamation } from "@/utils/roomsData";
import { useProblems } from "@/components/app/HotelLists";
import { Line, Lines, Section } from "@/components/features/PageParts";
import { ProblemBars, type ProblemBar } from "@/components/features/ProblemBars";
import { hotelDay } from "@/lib/analytics";
import { formatDay } from "@/lib/calendar";
import { REQUEST_KINDS, type RequestKind } from "@/lib/request-kinds";
import { OTHER_PROBLEM, OTHER_PROBLEM_LABEL, countProblems } from "@/lib/problems";

/** How many problems the ranking shows. */
const TOP = 8;

/** The requests of a type over the period, on its page; with `problem` (a problemKey), those of one problem. */
export function requestsFor(kind: RequestKind, period: { from: string; to: string }, problem?: string): string {
  return `${REQUEST_KINDS[kind].path}?${new URLSearchParams({ ...(problem && { problem }), from: period.from, to: period.to }).toString()}`;
}

/** The most reported problems, each with its share of the requests. */
export function topProblems(tickets: readonly Reclamation[], limit: number): ProblemBar[] {
  return countProblems(tickets)
    .slice(0, limit)
    .map((c) => ({ ...c, percentage: (c.count / tickets.length) * 100 }));
}

/**
 * Analyses: what was reported over the period, for one type of request. The most reported problems, each
 * « Autre » name on its own; then every « Autre » name, the problems the list does not
 * have yet. Each line opens the requests behind it.
 */
export const ProblemsReport = memo(function ProblemsReport({
  kind,
  tickets,
  period,
  departmentName,
}: {
  kind: RequestKind;
  /** The requests of this type received over the period. */
  tickets: readonly Reclamation[];
  period: { from: string; to: string };
  departmentName: (code: string) => string;
}) {
  const problems = useProblems();
  const counts = useMemo(() => countProblems(tickets), [tickets]);
  const top = useMemo(() => topProblems(tickets, TOP), [tickets]);
  const others = useMemo(() => counts.filter((c) => c.category === OTHER_PROBLEM), [counts]);

  const reviews = useMemo(() => tickets.filter((t) => t.source === "review"), [tickets]);
  const fromReviews = useMemo(() => countProblems(reviews), [reviews]);

  return (
    <div className="grid grid-cols-1 gap-x-8 gap-y-6 xl:grid-cols-2">
      <Section title="Les plus signalés">
        {top.length ? <ProblemBars problems={top} href={(p) => requestsFor(kind, period, p.key)} /> : <p className="text-sm text-fg-muted">Aucune requête sur cette période.</p>}
      </Section>

      <Section title={`Hors liste (« ${OTHER_PROBLEM_LABEL} »)`} count={others.length}>
        {others.length ? (
          <Lines>
            {others.map((c) => (
              <Line
                key={c.key}
                href={requestsFor(kind, period, c.key)}
                title={c.other_problem}
                detail={[c.departments.map(departmentName).join(", "), c.lastAt && `dernière le ${formatDay(hotelDay(c.lastAt))}`].filter(Boolean).join(" · ")}
                trailing={<span className="shrink-0 text-sm tabular-nums text-fg-secondary">{c.count}×</span>}
                chevron
              />
            ))}
          </Lines>
        ) : (
          <p className="text-sm text-fg-muted">Tout ce qui a été signalé figurait dans la liste.</p>
        )}
      </Section>

      {fromReviews.length > 0 && (
        <Section title="Dans les avis clients" count={reviews.length}>
          <Lines>
            {fromReviews.map((c) => (
              <Line key={c.key} href={requestsFor(kind, period, c.key)} title={problems.label(c)} detail={c.departments.map(departmentName).join(", ")} trailing={<span className="shrink-0 text-sm tabular-nums text-fg-secondary">{c.count}×</span>} chevron />
            ))}
          </Lines>
        </Section>
      )}
    </div>
  );
});
