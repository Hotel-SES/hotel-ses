"use client";

import type { ReactNode } from "react";
import { Check } from "lucide-react";
import { cn } from "@/lib/utils";

export function ToggleChip({
  pressed,
  onClick,
  label,
  trailing,
  ariaLabel,
}: {
  pressed: boolean | "mixed";
  onClick: () => void;
  label: string;
  trailing?: ReactNode;
  ariaLabel?: string;
}) {
  const on = pressed === true;
  return (
    <button
      type="button"
      aria-pressed={pressed}
      aria-label={ariaLabel}
      onClick={onClick}
      className={cn(
        "focus-ring inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-sm transition-colors",
        on ? "border-brand bg-brand text-brand-foreground" : pressed === "mixed" ? "border-brand text-fg hover:bg-surface-hover" : "border-border text-fg-secondary hover:bg-surface-hover"
      )}
    >
      {on && <Check className="size-3.5" strokeWidth={3} aria-hidden />}
      {label}
      {trailing !== undefined && (
        <span className={cn("tabular-nums", on ? "opacity-80" : "text-fg-muted")} aria-hidden>
          {trailing}
        </span>
      )}
    </button>
  );
}
