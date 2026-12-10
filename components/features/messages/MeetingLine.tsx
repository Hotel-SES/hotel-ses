"use client";

import { Video } from "lucide-react";
import { ButtonLink } from "@/components/ui/button-link";
import { JOIN_LOOK } from "@/components/features/meetings/CallParts";
import { useCall } from "@/components/features/meetings/CallProvider";
import { formatTime } from "@/lib/datetime";
import { meetingSummary, type Message } from "@/lib/messages";
import { cn } from "@/lib/utils";

/**
 * A meeting in the conversation: who started it and when, then « en cours » with a way
 * in, or how long it lasted and how many came. Written by the database, never edited.
 */
export function MeetingLine({ message, mine, canJoin }: { message: Message; mine: boolean; canJoin: boolean }) {
  const { call } = useCall();
  const meeting = message.meeting;
  if (!meeting) return null;
  const live = meeting.ended_at === null;
  const inIt = call?.meetingId === meeting.id;
  const who = mine ? "Vous avez" : `${message.sender_name.split(" ")[0]} a`;

  return (
    <div className="my-2 flex items-center gap-3 self-center rounded-2xl bg-surface px-3 py-2 shadow-sm ring-1 ring-border">
      <span className={cn("grid size-9 shrink-0 place-items-center rounded-full [&>svg]:size-4", live ? "bg-success text-bg" : "bg-surface-hover text-fg-muted")}>
        <Video aria-hidden />
      </span>
      <div className="min-w-0">
        <p className="text-sm text-fg">
          {who} démarré une réunion · <span className="tabular-nums">{formatTime(meeting.started_at)}</span>
        </p>
        <p className={cn("text-xs", live ? "font-medium text-success" : "text-fg-muted")}>{meetingSummary(meeting, message.sender_staff_id)}</p>
      </div>
      {live && canJoin && (
        <ButtonLink href={`/meetings/${meeting.id}`} size="sm" className={cn(JOIN_LOOK, "ml-1 shrink-0 rounded-full")}>
          {inIt ? "Revenir" : "Rejoindre"}
        </ButtonLink>
      )}
    </div>
  );
}
