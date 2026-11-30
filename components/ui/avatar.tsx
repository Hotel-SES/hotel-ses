"use client";

import { cn } from "@/lib/utils";
import { initials } from "@/lib/avatar";

const SIZES = { sm: "size-8 text-xs", md: "size-10 text-sm", lg: "size-14 text-base" } as const;

/**
 * A person's avatar: the picture at `src` (lib/avatar.ts: their initials on a colour)
 * over the same initials in plain text, which show while it loads, offline, or when
 * there is no picture. Decorative: the name
 * is always written beside it.
 */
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
