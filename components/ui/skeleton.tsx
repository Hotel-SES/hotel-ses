import type { CSSProperties } from "react";
import { cn } from "@/lib/utils";

export function Skeleton({ className, style }: { className?: string; style?: CSSProperties }) {
  return (
    <span data-skeleton aria-hidden className={cn("relative block overflow-hidden rounded-md bg-border", className)} style={style}>
      <span className="skeleton-sweep absolute inset-0" />
    </span>
  );
}

export function SkeletonText({ className }: { className?: string }) {
  return (
    <span className="flex h-[1lh] max-w-full items-center">
      <Skeleton className={cn("h-[.72em] max-w-full rounded-[.3em]", className)} />
    </span>
  );
}

const AVATAR = { sm: "size-8", md: "size-10" } as const;

export function SkeletonAvatar({ size = "md" }: { size?: keyof typeof AVATAR }) {
  return <Skeleton className={cn("shrink-0 rounded-full", AVATAR[size])} />;
}
