"use client";

import Link from "next/link";
import { useProblems } from "@/components/app/HotelLists";
import { plural } from "@/lib/format";

/** One bar: a problem (« Autre » with its words), how often, and its share. */
export interface ProblemBar {
  key: string;
  category: string;
  other_problem?: string | null;
  count: number;
  percentage: number;
}

/** Problems as ranked bars; with `href`, each one opens the requests behind it. */
export function ProblemBars({ problems, href }: { problems: readonly ProblemBar[]; href?: (problem: ProblemBar) => string }) {
  const catalog = useProblems();
  return (
    <ul className={href ? "-mx-2 flex flex-col gap-1" : "flex flex-col gap-1"}>
      {problems.map((p, i) => {
        const label = catalog.label(p);
        const body = (
          <>
            <div className="mb-1.5 flex items-center justify-between gap-3 text-sm">
              <span className="inline-flex min-w-0 items-center gap-2">
                <span className="w-5 shrink-0 text-xs tabular-nums text-fg-muted">{i + 1}.</span>
                <span className="truncate" title={label}>
                  {label}
                </span>
              </span>
              <span className="shrink-0 tabular-nums text-fg-secondary">
                {p.count}× <span className="text-fg-muted">({Math.round(p.percentage)} %)</span>
              </span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-surface-hover" aria-hidden>
              <div className="h-full rounded-full bg-fg" style={{ width: `${Math.max(4, p.percentage)}%` }} />
            </div>
          </>
        );
        return (
          <li key={p.key}>
            {href ? (
              <Link
                href={href(p)}
                className="block rounded-lg px-2 py-1.5 outline-none transition-colors hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-ring"
                aria-label={`${label} : ${plural(p.count, "fois", "fois")}, voir la liste`}
              >
                {body}
              </Link>
            ) : (
              <div className="py-1">{body}</div>
            )}
          </li>
        );
      })}
    </ul>
  );
}
