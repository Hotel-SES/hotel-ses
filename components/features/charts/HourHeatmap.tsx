"use client";

import { useId, useMemo, useState } from "react";
import { heatLevel } from "@/lib/analytics";
import { WEEKDAY_NAMES } from "@/lib/calendar";
import { cn } from "@/lib/utils";

const LEVELS = 4;
/** One hue, light to dark (the app's ink): more requests, darker. Level 0 is an empty cell. */
const SHADE = ["", "18%", "38%", "62%", "88%"];
const shade = (level: number) => (level ? { background: `color-mix(in oklab, var(--color-fg) ${SHADE[level]}, transparent)` } : undefined);

/**
 * When requests arrive across the week: a row per weekday (Monday first), a column
 * per hour (hotel time), darker where more came in. Under 36rem of room the hours go
 * by two, so a phone keeps every column readable. A line above says what the pointer
 * is on; the busiest moment is named under it; the full table is there for screen readers.
 */
export function HourHeatmap({ grid, label, unit }: { grid: number[][]; label: string; unit: [string, string] }) {
  const id = useId();
  const [active, setActive] = useState<{ day: number; from: number; to: number; count: number } | null>(null);
  const count = (n: number) => `${n} ${n > 1 ? unit[1] : unit[0]}`;

  const byTwo = useMemo(() => grid.map((row) => Array.from({ length: 12 }, (_, i) => row[2 * i] + row[2 * i + 1])), [grid]);
  const largest = Math.max(...grid.flat(), 0);
  const largestByTwo = Math.max(...byTwo.flat(), 0);

  const peak = useMemo(() => {
    let best = { day: 0, hour: 0, count: 0 };
    grid.forEach((row, day) => row.forEach((n, hour) => n > best.count && (best = { day, hour, count: n })));
    return best;
  }, [grid]);

  const readout = active
    ? `${WEEKDAY_NAMES[active.day]}, ${active.from} h – ${active.to} h : ${count(active.count)}`
    : peak.count
      ? `Le plus chargé : ${WEEKDAY_NAMES[peak.day].toLowerCase()}, ${peak.hour} h – ${peak.hour + 1} h (${count(peak.count)})`
      : "Aucune demande sur la période";

  const rows = (cells: number[][], hoursPer: number, top: number, className: string) => (
    <div
      className={cn("grid gap-[3px]", className)}
      style={{ gridTemplateColumns: `2.25rem repeat(${24 / hoursPer}, minmax(0, 1fr))` }}
      onMouseLeave={() => setActive(null)}
      aria-hidden
    >
      {cells.map((row, day) => (
        <div key={day} className="contents">
          <span className="self-center pr-1 text-[11px] text-fg-muted">{WEEKDAY_NAMES[day].slice(0, 3)}</span>
          {row.map((n, i) => (
            <span
              key={i}
              onMouseEnter={() => setActive({ day, from: i * hoursPer, to: (i + 1) * hoursPer, count: n })}
              className={cn(
                "aspect-square min-h-3 rounded-[3px]",
                n ? "" : "bg-surface-hover",
                active?.day === day && active.from === i * hoursPer && "outline outline-2 outline-offset-1 outline-fg"
              )}
              style={shade(heatLevel(n, top, LEVELS))}
            />
          ))}
        </div>
      ))}
      <span />
      {Array.from({ length: 24 / hoursPer }, (_, i) => (
        <span key={i} className="text-center text-[10px] tabular-nums text-fg-muted">
          {(i * hoursPer) % 6 === 0 ? `${i * hoursPer}` : ""}
        </span>
      ))}
    </div>
  );

  return (
    <figure className="@container flex flex-col gap-3" aria-labelledby={`${id}-caption`}>
      <p className="min-h-5 text-sm text-fg-secondary" aria-live="polite">
        {readout}
      </p>
      {rows(byTwo, 2, largestByTwo, "@xl:hidden")}
      {rows(grid, 1, largest, "hidden @xl:grid")}
      <div className="flex items-center justify-end gap-1.5 text-[11px] text-fg-muted" aria-hidden>
        <span>Moins</span>
        {[0, 1, 2, 3, 4].map((l) => (
          <span key={l} className={cn("size-3 rounded-[3px]", !l && "bg-surface-hover")} style={shade(l)} />
        ))}
        <span>Plus</span>
      </div>
      <figcaption id={`${id}-caption`} className="sr-only">
        {label}
      </figcaption>
      {/* sr-only on a wrapper, not on the <table>: a table ignores width: 1px and keeps
          its full width, which widened the whole page on a phone */}
      <div className="sr-only">
        <table>
          <caption>{label}</caption>
          <thead>
            <tr>
              <th scope="col">Jour</th>
              {grid[0].map((_, h) => (
                <th key={h} scope="col">{`${h} h`}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {grid.map((row, day) => (
              <tr key={day}>
                <th scope="row">{WEEKDAY_NAMES[day]}</th>
                {row.map((n, h) => (
                  <td key={h}>{n}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </figure>
  );
}
