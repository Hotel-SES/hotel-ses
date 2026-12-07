"use client";

import type { ReactNode } from "react";
import { Plus } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Primary floating action. Sits above the mobile bottom nav and safe area. It covers
 * the bottom-right corner of the page, so while one is shown the page gets room to
 * scroll its last row clear of it (app/globals.css, `[data-fab]`).
 */
export function Fab({
  label,
  onClick,
  icon,
  className,
}: {
  label: string;
  onClick: () => void;
  icon?: ReactNode;
  className?: string;
}) {
  return (
    <button
      type="button"
      data-fab
      data-tour="fab"
      onClick={onClick}
      aria-label={label}
      title={label}
      className={cn(
        "focus-ring fixed right-4 z-30 print:hidden grid size-14 place-items-center rounded-full bg-brand text-brand-foreground shadow-float transition-transform hover:bg-brand-hover active:scale-95 [&>svg]:size-6",
        "bottom-[calc(5rem+var(--safe-bottom))] md:bottom-8 md:right-8",
        className
      )}
    >
      {icon ?? <Plus aria-hidden />}
    </button>
  );
}
