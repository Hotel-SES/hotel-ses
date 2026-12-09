"use client";

import { useState, type ReactNode, type RefObject } from "react";
import { Avatar } from "@/components/ui/avatar";
import { AnchoredPopover } from "@/components/ui/anchored-popover";
import { CheckCircle } from "@/components/ui/check-circle";
import { useJobs, useServices } from "@/components/app/HotelLists";
import { avatarSrc } from "@/lib/avatar";
import type { ChatPerson } from "@/lib/messages";
import { cn } from "@/lib/utils";

/* The pieces the messenger's screens share (the list, a conversation, new chat, members). */

/** A round icon button (back, ⋮, the camera…). */
export const ICON_BUTTON = "focus-ring grid size-10 shrink-0 place-items-center rounded-full text-fg-secondary transition-colors hover:bg-surface-hover hover:text-fg disabled:opacity-50 [&>svg]:size-5";

/** What meetings will do, said wherever they are offered until they exist. */
export const MEETINGS_SOON = {
  start: "Réunions vidéo : bientôt, une réunion démarrée tout de suite, avec qui vous voulez.",
  plan: "Planifier une réunion : bientôt, elle sera aussi dans le calendrier de chacun.",
  /** From a conversation: with its people. */
  startWith: (isGroup: boolean) => `Réunions vidéo : bientôt, la caméra démarrera une réunion avec ${isGroup ? "les membres du groupe" : "cette personne"}.`,
  planWith: "Planifier une réunion avec les membres : bientôt, elle sera aussi dans le calendrier de chacun.",
};

/** A person: face, name, then job and service. `compact`: in a sheet; `suffix`: e.g. « Vous ». */
/** The green dot on an avatar: this person has the app open on screen (useOnline). */
export function OnlineDot() {
  return <span className="absolute bottom-0 right-0 size-3 rounded-full bg-success ring-2 ring-surface" role="img" aria-label="En ligne" />;
}

export function PersonLine({ person, compact = false, suffix, online = false }: { person: ChatPerson; compact?: boolean; suffix?: string; online?: boolean }) {
  const jobs = useJobs();
  const services = useServices();
  return (
    <>
      <span className="relative shrink-0">
        <Avatar src={avatarSrc({ username: person.username })} name={person.full_name} size="md" className={compact ? "size-10" : "size-12"} />
        {online && <OnlineDot />}
      </span>
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate text-fg", compact ? "text-sm font-medium" : "text-[15px]")}>
          {person.full_name}
          {suffix && <span className="ml-1.5 font-normal text-fg-muted">· {suffix}</span>}
        </span>
        <span className="block truncate text-sm text-fg-muted">
          {jobs.label(person.role)} · {services.name(person.department)}
        </span>
      </span>
    </>
  );
}

/** A person to tick, for a new group or to add to one. */
export function PersonCheckRow({ person, checked, onToggle, compact = false }: { person: ChatPerson; checked: boolean; onToggle: () => void; compact?: boolean }) {
  return (
    <button
      type="button"
      role="checkbox"
      aria-checked={checked}
      onClick={onToggle}
      className={cn("focus-ring flex w-full items-center gap-3 rounded-xl text-left transition-colors hover:bg-surface-hover", compact ? "h-16 px-2" : "h-[4.5rem] px-3")}
    >
      <PersonLine person={person} compact={compact} />
      <CheckCircle checked={checked} />
    </button>
  );
}

export function MenuItem({ icon, label, onClick, tone, badge }: { icon: ReactNode; label: string; onClick: () => void; tone?: "danger"; badge?: string }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={cn(
        "focus-ring flex h-10 w-full items-center gap-3 rounded-md px-3 text-left text-sm transition-colors [&>svg]:size-4",
        tone === "danger" ? "text-danger hover:bg-danger-subtle" : "text-fg hover:bg-surface-hover"
      )}
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {badge && <span className="shrink-0 rounded-full bg-surface-hover px-2 py-0.5 text-[11px] text-fg-muted">{badge}</span>}
    </button>
  );
}

/**
 * A menu under its button. An entry for what is coming says so in place of the menu
 * (`soon(text)`) instead of doing nothing; closing forgets it.
 */
export function Menu({
  open,
  onClose,
  anchorRef,
  label,
  className,
  children,
}: {
  open: boolean;
  onClose: () => void;
  anchorRef: RefObject<HTMLElement | null>;
  label: string;
  className?: string;
  children: (soon: (text: string) => void) => ReactNode;
}) {
  const [note, setNote] = useState<string | null>(null);
  const close = () => {
    setNote(null);
    onClose();
  };
  return (
    <AnchoredPopover open={open} onClose={close} anchorRef={anchorRef} align="end" role="menu" aria-label={label} className={cn("w-72 max-w-[calc(100vw-1.5rem)] p-1", className)}>
      {note ? <p className="px-3 py-2.5 text-sm text-fg-secondary">{note}</p> : children(setNote)}
    </AnchoredPopover>
  );
}
