"use client";

import { avatarSrc } from "@/lib/avatar";
import { cn } from "@/lib/utils";
import { Avatar } from "./avatar";

const SIZE = { xs: "size-6 text-[10px]", sm: "size-8 text-xs" } as const;

/**
 * A few people as overlapping avatars, then « +N » (after the easyui avatar stack). A
 * surface ring separates the faces. The names are the accessible text (`label`), so the
 * stack can stand alone in a line; the first name is listed first.
 */
export function AvatarStack({
  people,
  max = 4,
  size = "xs",
  label,
  className,
}: {
  people: readonly { id: number; full_name: string; username?: string | null }[];
  max?: number;
  size?: keyof typeof SIZE;
  /** What the people are (« Personnes concernées »), read before their names. */
  label: string;
  className?: string;
}) {
  if (!people.length) return null;
  const shown = people.slice(0, people.length > max ? max - 1 : max);
  const more = people.length - shown.length;
  const names = people.map((p) => p.full_name).join(", ");
  return (
    <span role="img" aria-label={`${label} : ${names}`} title={names} className={cn("flex shrink-0 items-center", className)}>
      {shown.map((p, i) => (
        <Avatar key={p.id} src={avatarSrc({ username: p.username, staffId: p.id })} name={p.full_name} className={cn(SIZE[size], "ring-2 ring-surface", i > 0 && "-ml-2")} />
      ))}
      {more > 0 && (
        <span aria-hidden className={cn(SIZE[size], "-ml-2 grid place-items-center rounded-full bg-surface-hover font-medium tabular-nums text-fg-muted ring-2 ring-surface")}>
          +{more}
        </span>
      )}
    </span>
  );
}
