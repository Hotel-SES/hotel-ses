"use client";

import { cn } from "@/lib/utils";

/** Label and count, a longer label gets more room: three tabs fit a phone without scrolling sideways. */
export function TabBar<T extends string>({
  label,
  tabs,
  value,
  onChange,
  className,
}: {
  label: string;
  /** `badge`: how many wait there; none at 0. */
  tabs: readonly { id: T; label: string; badge?: number }[];
  /** Undefined: none is open. */
  value: T | undefined;
  onChange: (id: T) => void;
  className?: string;
}) {
  return (
    <div role="tablist" aria-label={label} className={cn("flex gap-0.5 rounded-xl bg-surface-hover p-1 sm:gap-1", className)}>
      {tabs.map((t) => (
        <button
          key={t.id}
          type="button"
          role="tab"
          aria-selected={value === t.id}
          onClick={() => onChange(t.id)}
          className={cn(
            "focus-ring flex min-h-11 min-w-0 flex-auto items-center justify-center gap-1 rounded-lg px-0.5 text-xs sm:gap-1.5 font-medium transition-colors sm:text-sm",
            value === t.id ? "bg-surface text-fg shadow-card" : "text-fg-muted hover:text-fg"
          )}
        >
          <span className="min-w-0 truncate">{t.label}</span>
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
