"use client";

import type { ButtonHTMLAttributes } from "react";
import { cn } from "@/lib/utils";

/**
 * An on/off switch (WAI-ARIA switch pattern): a button with role="switch" and
 * aria-checked, toggled by click, Space or Enter. Name it with aria-label or
 * aria-labelledby. The hit area is 44 px tall around a smaller track.
 */
export function Switch({ checked, onCheckedChange, className, ...props }: Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onChange" | "role"> & { checked: boolean; onCheckedChange: (checked: boolean) => void }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onCheckedChange(!checked)}
      className={cn("focus-ring group inline-flex h-11 shrink-0 items-center rounded-full px-1 disabled:cursor-not-allowed disabled:opacity-50", className)}
      {...props}
    >
      <span className={cn("relative inline-flex h-6 w-11 items-center rounded-full border transition-colors", checked ? "border-success bg-success" : "border-border-strong bg-surface-hover")}>
        <span
          aria-hidden
          className={cn("size-5 rounded-full bg-white shadow-sm transition-transform motion-reduce:transition-none", checked ? "translate-x-[1.3rem]" : "translate-x-0.5")}
        />
      </span>
    </button>
  );
}
