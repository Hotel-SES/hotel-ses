"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

/** From this many tabs, a phone scrolls them sideways instead of squeezing the labels. */
const SCROLL_FROM = 5;

/** Label and count, a longer label gets more room: four tabs fit a phone without scrolling sideways. */
export function TabBar<T extends string>({
  label,
  tabs,
  value,
  onChange,
  className,
}: {
  label: string;
  /** `badge`: how many wait there (red; none at 0). `count`: how many there are (plain). */
  tabs: readonly { id: T; label: string; badge?: number; count?: number }[];
  /** Undefined: none is open. */
  value: T | undefined;
  onChange: (id: T) => void;
  className?: string;
}) {
  const scrolls = tabs.length >= SCROLL_FROM;
  const bar = useRef<HTMLDivElement>(null);
  // the open tab stays in sight when the row is wider than the phone
  useEffect(() => {
    const row = bar.current;
    const open = row?.querySelector<HTMLElement>("[aria-selected=true]");
    if (row && open && row.scrollWidth > row.clientWidth) row.scrollLeft = open.offsetLeft - (row.clientWidth - open.offsetWidth) / 2;
  }, [value]);
  return (
    <div ref={bar} role="tablist" aria-label={label} className={cn("relative flex gap-0.5 rounded-xl bg-surface-hover p-1 sm:gap-1", scrolls && "overflow-x-auto [scrollbar-width:none]", className)}>
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={cn(
            "focus-ring flex min-h-11 flex-auto items-center justify-center gap-1 rounded-lg text-xs font-medium transition-colors sm:gap-1.5 sm:text-sm",
            scrolls ? "shrink-0 px-3 max-sm:text-sm" : "min-w-0 px-0.5",
            value === t.id ? "bg-surface text-fg shadow-card" : "text-fg-muted hover:text-fg"
          )}
        >
          <span className="min-w-0 truncate">{t.label}</span>
          {t.count !== undefined && <span className="shrink-0 tabular-nums">{t.count}</span>}
          {t.badge ? (
            <span className="grid min-w-5 shrink-0 place-items-center rounded-full bg-danger-solid px-1 text-xs font-semibold leading-5 text-white" aria-label={`${t.badge} à traiter`}>
              {t.badge}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}
