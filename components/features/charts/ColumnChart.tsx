"use client";

import { useId, useState } from "react";
import { cn } from "@/lib/utils";

/**
 * One series as columns (a value per day, per hour…), in the app's neutral ink: thin
 * columns with rounded tops on a baseline, two recessive grid lines, sparse axis
 * labels, a tooltip on hover or keyboard focus, and the full table for screen
 * readers. One series, so no legend: the panel's title names it.
 */
export function ColumnChart({
  values,
  labels,
  ticks,
  format,
  max,
  label,
  highlight,
}: {
  values: readonly number[];
  /** What each column is, in full ("lundi 1 décembre", "14 h"): tooltip and table. */
  labels: readonly string[];
  /** Short axis text per column; empty strings are skipped (keep it sparse). */
  ticks: readonly string[];
  format: (value: number) => string;
  /** Top of the scale; defaults to the largest value. */
  max?: number;
  /** What the chart shows, for screen readers and the table's caption. */
  label: string;
  /** A column to mark (the busiest hour…). */
  highlight?: number;
}) {
  const id = useId();
  const [active, setActive] = useState<number | null>(null);
  const largest = Math.max(max ?? 0, ...values, 1);
  // counts get an even top, so the middle grid line is a whole number too
  const top = max === undefined && values.every(Number.isInteger) ? largest + (largest % 2) : largest;
  const pct = (v: number) => `${Math.max(0, Math.min(1, v / top)) * 100}%`;

  return (
    <figure className="flex flex-col gap-2">
      <div className="relative" role="img" aria-labelledby={`${id}-caption`}>
        {/* grid: the top and the middle of the scale, quiet */}
        <div className="pointer-events-none absolute inset-x-0 top-0 h-40" aria-hidden>
          {[0, 0.5].map((f) => (
            <div key={f} className="absolute inset-x-0 border-t border-dashed border-border" style={{ top: `${f * 100}%` }}>
              <span className="absolute -top-2.5 left-0 bg-surface pr-1 text-[11px] tabular-nums text-fg-muted">{format(top * (1 - f))}</span>
            </div>
          ))}
        </div>
        <div className="flex h-40 items-end gap-0.5 border-b border-border-strong pl-10" onMouseLeave={() => setActive(null)}>
          {values.map((v, i) => (
            <div
              key={i}
              tabIndex={0}
              onMouseEnter={() => setActive(i)}
              onFocus={() => setActive(i)}
              onBlur={() => setActive(null)}
              aria-label={`${labels[i]} : ${format(v)}`}
              className="group relative flex h-full min-w-0 flex-1 cursor-default items-end justify-center outline-none"
            >
              <span
                className={cn(
                  "block w-full max-w-6 rounded-t-[4px] transition-colors",
                  i === active ? "bg-fg" : i === highlight ? "bg-fg-secondary" : "bg-fg-muted/60",
                  v === 0 && "h-px rounded-none bg-border-strong"
                )}
                style={v === 0 ? undefined : { height: pct(v) }}
              />
              {i === active && (
                <span
                  className={cn(
                    "pointer-events-none absolute bottom-full z-10 mb-1 whitespace-nowrap rounded-md border border-border bg-surface-raised px-2 py-1 text-xs shadow-float",
                    i < values.length / 3 ? "left-0" : i > (values.length * 2) / 3 ? "right-0" : "left-1/2 -translate-x-1/2"
                  )}
                  role="tooltip"
                >
                  <span className="block text-fg-muted">{labels[i]}</span>
                  <span className="block font-semibold tabular-nums text-fg">{format(v)}</span>
                </span>
              )}
            </div>
          ))}
        </div>
        <div className="flex gap-0.5 pl-10 pt-1" aria-hidden>
          {ticks.map((t, i) => (
            <span key={i} className="min-w-0 flex-1 overflow-visible whitespace-nowrap text-center text-[11px] tabular-nums text-fg-muted">
              {t}
            </span>
          ))}
        </div>
      </div>
      <figcaption id={`${id}-caption`} className="sr-only">
        {label}
      </figcaption>
      {/* sr-only on a wrapper, not on the <table>: a table ignores width: 1px and keeps
          its full width, which widened the whole page on a phone */}
      <div className="sr-only">
        <table>
          <caption>{label}</caption>
          <tbody>
            {values.map((v, i) => (
              <tr key={i}>
                <th scope="row">{labels[i]}</th>
                <td>{format(v)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
