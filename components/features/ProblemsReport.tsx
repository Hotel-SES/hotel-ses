"use client";

import { memo, useMemo } from "react";
import type { Reclamation } from "@/utils/roomsData";
import { useProblems } from "@/components/app/HotelLists";
import { Line, Lines, Section } from "@/components/features/PageParts";
import { ProblemBars, type ProblemBar } from "@/components/features/ProblemBars";
import { hotelDay } from "@/lib/analytics";
import { formatDay } from "@/lib/calendar";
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
  const problems = useProblems();
  const counts = useMemo(() => countProblems(tickets), [tickets]);
  const top: ProblemBar[] = useMemo(
    () => counts.slice(0, TOP).map((c) => ({ ...c, percentage: tickets.length ? (c.count / tickets.length) * 100 : 0 })),
    [counts, tickets.length]
  );
  const others = useMemo(() => counts.filter((c) => c.category === OTHER_PROBLEM), [counts]);

  const reviews = useMemo(() => tickets.filter((t) => t.source === "review"), [tickets]);
  const fromReviews = useMemo(() => countProblems(reviews), [reviews]);

  return (
    <div className="grid grid-cols-1 gap-x-8 gap-y-6 xl:grid-cols-2">
      <Section title="Les plus signalés">
        {top.length ? <ProblemBars problems={top} href={(p) => requestsFor(p.key, period)} /> : <p className="text-sm text-fg-muted">Aucune requête sur cette période.</p>}
      </Section>

      <Section title={`Hors liste (« ${OTHER_PROBLEM_LABEL} »)`} count={others.length}>
        {others.length ? (
          <Lines>
            {others.map((c) => (
              <Line
                key={c.key}
                href={requestsFor(c.key, period)}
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
              <Line key={c.key} href={requestsFor(c.key, period)} title={problems.label(c)} detail={c.departments.map(departmentName).join(", ")} trailing={<span className="shrink-0 text-sm tabular-nums text-fg-secondary">{c.count}×</span>} chevron />
            ))}
          </Lines>
        </Section>
      )}
    </div>
  );
});
