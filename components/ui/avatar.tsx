"use client";

import { cn } from "@/lib/utils";
import { initials } from "@/lib/avatar";

const SIZES = { sm: "size-8 text-xs", md: "size-10 text-sm", lg: "size-14 text-base" } as const;

export function Avatar({ src, name, size = "sm", className }: { src: string | null; name: string; size?: keyof typeof SIZES; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("relative grid shrink-0 select-none place-items-center overflow-hidden rounded-full bg-surface-hover font-medium text-fg-muted", SIZES[size], className)}
    >
      {initials(name)}
      {src && (
        <img
          src={src}
          alt=""
          loading="lazy"
          decoding="async"
          className="absolute inset-0 size-full"
          onError={(e) => {
            e.currentTarget.hidden = true;
          }}
        />
      )}
    </span>
  );
}
