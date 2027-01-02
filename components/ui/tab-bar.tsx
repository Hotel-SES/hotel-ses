"use client";

import { useEffect, useRef } from "react";
import { SkeletonText } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const SCROLL_FROM = 5;
const BAR = "relative flex gap-0.5 rounded-xl bg-surface-hover p-1 sm:gap-1";
const TAB = "flex min-h-11 flex-auto items-center justify-center gap-1 rounded-lg text-xs font-medium sm:gap-1.5 sm:text-sm";
const PICKED = "bg-surface text-fg shadow-card";
const scrolling = (tabs: number) => tabs >= SCROLL_FROM;
const tabWidth = (scrolls: boolean) => (scrolls ? "shrink-0 px-3 max-sm:text-sm" : "min-w-0 px-0.5");

export function TabBar<T extends string>({
  label,
  tabs,
  value,
  onChange,
  className,
}: {
  label: string;
  tabs: readonly { id: T; label: string; badge?: number; count?: number }[];
  value: T | undefined;
  onChange: (id: T) => void;
  className?: string;
}) {
  const scrolls = scrolling(tabs.length);
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const row = bar.current;
    const open = row?.querySelector<HTMLElement>("[aria-selected=true]");
    if (row && open && row.scrollWidth > row.clientWidth) row.scrollLeft = open.offsetLeft - (row.clientWidth - open.offsetWidth) / 2;
  }, [value]);
  return (
    <div ref={bar} role="tablist" aria-label={label} className={cn(BAR, scrolls && "swipe-row", className)}>
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={cn(
            TAB,
            "focus-ring transition-colors",
            tabWidth(scrolls),
            value === t.id ? PICKED : "text-fg-muted hover:text-fg"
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

export function TabBarSkeleton({ tabs, picked = 0 }: { tabs: number; picked?: number }) {
  const scrolls = scrolling(tabs);
  return (
    <div className={cn(BAR, scrolls && "overflow-hidden")}>
      {Array.from({ length: tabs }, (_, i) => (
        <span key={i} className={cn(TAB, tabWidth(scrolls), i === picked && PICKED)}>
          <SkeletonText className="w-16 sm:w-20" />
        </span>
      ))}
    </div>
  );
}
