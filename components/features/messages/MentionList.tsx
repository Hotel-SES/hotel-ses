"use client";

import { useEffect, useRef } from "react";
import { UsersRound } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { avatarSrc } from "@/lib/avatar";
import { cn } from "@/lib/utils";

export interface MentionChoice {
  key: string;
  /** What goes after the @. */
  name: string;
  detail: string;
  /** Null: the whole group. */
  person: { id: number; username: string | null } | null;
}

/** Who can be tagged, above the composer while an @ is being typed. */
export function MentionList({ id, choices, active, onPick }: { id: string; choices: MentionChoice[]; active: number; onPick: (choice: MentionChoice) => void }) {
  const list = useRef<HTMLUListElement>(null);
  useEffect(() => {
    list.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active]);
  return (
    <ul ref={list} id={id} role="listbox" aria-label="Mentionner" className="chat-scroll absolute inset-x-2 bottom-full z-10 mb-1 max-h-60 overflow-y-auto rounded-xl border border-border bg-surface p-1 shadow-lg md:inset-x-4 md:max-w-sm">
      {choices.map((c, i) => (
        <li
          key={c.key}
          id={`${id}-${i}`}
          role="option"
          aria-selected={i === active}
          // the text field keeps the focus, and a phone its keyboard
          onPointerDown={(e) => e.preventDefault()}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => onPick(c)}
          className={cn("flex min-h-12 cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-surface-hover", i === active && "bg-surface-hover")}
        >
          {c.person ? (
            <Avatar src={avatarSrc({ username: c.person.username, staffId: c.person.id })} name={c.name} />
          ) : (
            <span className="grid size-8 shrink-0 place-items-center rounded-full bg-surface-hover text-fg-secondary [&>svg]:size-4">
              <UsersRound aria-hidden />
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium text-fg">{c.name}</span>
            <span className="block truncate text-xs text-fg-muted">{c.detail}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
