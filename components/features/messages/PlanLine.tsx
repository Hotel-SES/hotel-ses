"use client";

import { useEffect, useState } from "react";
import { CalendarClock, CalendarX2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { JOIN_LOOK } from "@/components/features/meetings/CallParts";
import { useCall } from "@/components/features/meetings/CallProvider";
import { meetingOpen, plannedWhen, recurrenceLabel, type CalendarEvent } from "@/lib/events";
import { toHotelDateTimeValue } from "@/lib/datetime";
import { planOccurrence, type Message, type PlanInfo } from "@/lib/messages";
import { cn } from "@/lib/utils";

/** A plan's occurrence as the calendar's sheet reads it (PlannedMeetingSheet). */
export function planEvent(plan: PlanInfo, conversationId: number, byName: string, occurrence: { start: string; end: string }): CalendarEvent {
  return {
    id: plan.id,
    layer: "meeting",
    conversation_id: conversationId,
    department: null,
    title: plan.title,
    note: plan.note,
    starts_at: occurrence.start,
    ends_at: occurrence.end,
    event_starts_at: plan.starts_at,
    event_ends_at: plan.ends_at,
    all_day: false,
    recurrence: plan.recurrence,
    series_id: null,
    original_start: null,
    status: null,
    channel: null,
    created_by_staff_id: plan.created_by_staff_id,
    by_name: byName,
    people: [],
    departments: [],
    rappels: plan.rappels,
  };
}

/** Ticks every 30 s, so « Rejoindre » shows when the meeting opens. */
function useNow() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

/**
 * A planned meeting in the conversation, one slim centred line: « Réunion prévue · Point
 * hebdo · jeu. 12/12 · 14:00–14:30 », « Rejoindre » from 10 minutes before, « Réunion
 * annulée » once cancelled. Opens its sheet (join, change, cancel).
 */
export function PlanLine({ message, mine, group, canJoin, onOpen }: { message: Message; mine: boolean; group: boolean; canJoin: boolean; onOpen: (event: CalendarEvent) => void }) {
  const { call, preparing, prepare } = useCall();
  const now = useNow();
  const plan = message.plan;
  const occurrence = plan ? planOccurrence(plan, now) : null;
  const by = group && !mine ? `${message.sender_name.split(" ")[0]} · ` : "";

  if (!plan || !occurrence) {
    return (
      <p className="my-1.5 flex max-w-full items-center gap-2 self-center rounded-full border border-border bg-surface px-3 py-1 text-xs text-fg-muted">
        <CalendarX2 className="size-3.5 shrink-0" aria-hidden />
        <span className="min-w-0 truncate">
          {by}Réunion annulée · {message.body}
        </span>
      </p>
    );
  }

  const event = planEvent(plan, message.conversation_id, message.sender_name, occurrence);
  const open = !occurrence.past && meetingOpen(event, now);
  const here = call?.conversationId === message.conversation_id || preparing?.conversationId === message.conversation_id;
  const offer = open && canJoin && !here;
  const repeats = plan.recurrence ? ` · ${recurrenceLabel(plan.recurrence, toHotelDateTimeValue(plan.starts_at).slice(0, 10)).toLowerCase()}` : "";

  return (
    <div className={cn("my-1.5 flex max-w-full items-center gap-1 self-center rounded-full border border-border bg-surface text-xs", offer ? "pr-1" : "")}>
      <button
        type="button"
        onClick={() => onOpen(event)}
        className={cn("focus-ring flex min-w-0 items-center gap-2 rounded-full py-1 pl-3 text-left transition-colors hover:bg-surface-hover", offer ? "pr-1" : "pr-3", occurrence.past ? "text-fg-muted" : "text-fg-secondary")}
        aria-label={`Réunion prévue : ${plan.title}, ${plannedWhen(event)}`}
      >
        <CalendarClock className={cn("size-3.5 shrink-0", !occurrence.past && "text-layer-meeting")} aria-hidden />
        <span className="min-w-0 truncate">
          {by}
          {open ? "Réunion ouverte" : "Réunion prévue"} · <span className="font-medium text-fg">{plan.title}</span> · <span className="tabular-nums">{plannedWhen(event)}</span>
          {repeats}
        </span>
      </button>
      {offer && (
        <Button size="sm" onClick={() => prepare({ meetingId: null, conversationId: message.conversation_id, plan: { eventId: plan.id, occurrence: occurrence.start } })} className={cn(JOIN_LOOK, "h-7 shrink-0 rounded-full px-3 text-xs")}>
          Rejoindre
        </Button>
      )}
    </div>
  );
}
