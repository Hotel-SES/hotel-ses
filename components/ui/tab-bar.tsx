"use client";

import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Icon over label, a longer label gets more room: up to four tabs fit a phone without scrolling sideways. */
export function TabBar<T extends string>({
  label,
  tabs,
  value,
  onChange,
  className,
}: {
  label: string;
  /** `badge`: how many wait there; none at 0. */
  tabs: readonly { id: T; label: string; icon: ReactNode; badge?: number }[];
  /** Undefined: none is open. */
  value: T | undefined;
  onChange: (id: T) => void;
  className?: string;
}) {
  return (
    <div role="tablist" aria-label={label} className={cn("flex gap-1 rounded-xl bg-surface-hover p-1", className)}>
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={cn(
            "focus-ring relative flex min-h-14 min-w-0 flex-auto flex-col items-center justify-center gap-1 rounded-lg px-0.5 text-xs font-medium transition-colors [&>svg]:size-5",
            value === t.id ? "bg-surface text-fg shadow-card" : "text-fg-muted hover:text-fg"
          )}
        >
          {t.icon}
          <span className="max-w-full truncate">{t.label}</span>
          {t.badge ? (
            <span className="absolute right-1.5 top-1 grid min-w-5 place-items-center rounded-full bg-danger-solid px-1 text-xs font-semibold leading-5 text-white" aria-label={`${t.badge} à traiter`}>
              {t.badge}
            </span>
          ) : null}
        </button>
      ))}
    </div>
  );
}
