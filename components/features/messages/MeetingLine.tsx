"use client";

import { Video, VideoOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { JOIN_LOOK } from "@/components/features/meetings/CallParts";
import { useCall } from "@/components/features/meetings/CallProvider";
import { formatTime } from "@/lib/datetime";
import { meetingLine, type Message } from "@/lib/messages";
import { cn } from "@/lib/utils";

/**
 * A meeting in the conversation, one slim centred line: « Réunion · 12:14 · 25 s · 2 personnes »,
 * « Réunion manquée · 12:25 », or « Réunion en cours » with a way in. Written by the database, never edited.
 */
export function MeetingLine({ message, mine, group, canJoin }: { message: Message; mine: boolean; group: boolean; canJoin: boolean }) {
  const { call, minimized, setMinimized, prepare, preparing } = useCall();
  const meeting = message.meeting;
  if (!meeting) return null;
  const { label, details, missed } = meetingLine(meeting, message.sender_staff_id, mine);
  const live = meeting.ended_at === null;
  const inIt = call?.meetingId === meeting.id;
  // in it and on screen above, or being prepared above: nothing to offer
  const offer = live && canJoin && !(inIt && !minimized) && preparing?.meetingId !== meeting.id;
  const by = group && !mine ? `${message.sender_name.split(" ")[0]} · ` : "";
  const Icon = missed ? VideoOff : Video;

  return (
    <div className={cn("my-1.5 flex max-w-full items-center gap-2 self-center rounded-full border border-border bg-surface py-1 pl-3 text-xs", offer ? "pr-1" : "pr-3", missed && !mine ? "text-danger" : "text-fg-muted")}>
      <Icon className={cn("size-3.5 shrink-0", live && "text-success")} aria-hidden />
      <span className={cn("min-w-0 truncate", live && "font-medium text-fg")}>
        {by}
        {label} · <span className="tabular-nums">{formatTime(meeting.started_at)}</span>
        {details && ` · ${details}`}
      </span>
      {offer &&
        (inIt ? (
          <Button size="sm" onClick={() => setMinimized(false)} className={cn(JOIN_LOOK, "h-7 shrink-0 rounded-full px-3 text-xs")}>
            Revenir
          </Button>
        ) : (
          <Button size="sm" onClick={() => prepare({ meetingId: meeting.id, conversationId: message.conversation_id })} className={cn(JOIN_LOOK, "h-7 shrink-0 rounded-full px-3 text-xs")}>
            Rejoindre
          </Button>
        ))}
    </div>
  );
}
