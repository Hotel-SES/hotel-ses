"use client";

import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Bell, CalendarClock, MessageSquareText, Pencil, Repeat, Trash2, Video } from "lucide-react";
import { cancelPlannedMeeting, planMeeting } from "@/app/meeting-actions";
import { HotelTimeNote } from "@/components/app/HotelTimeNote";
import { useFlash } from "@/components/app/notice";
import { ResponsiveSheet, SheetActions } from "@/components/app/ResponsiveSheet";
import { Detail, RappelsField, RepeatFields, repeatState, toRecurrence } from "@/components/features/calendar/EventFields";
import { DateTimeField } from "@/components/features/DateTimeField";
import { Field, TextArea, TextInput } from "@/components/features/Forms";
import { ButtonLink } from "@/components/ui/button-link";
import { SpringSelect } from "@/components/ui/spring-select";
import { Button } from "@/components/ui/button";
import { toHotelDateTimeValue } from "@/lib/datetime";
import { EVENT_NOTE_MAX, EVENT_TITLE_MAX, eventFormValues, meetingOpen, plannedWhen, rappelLabel, recurrenceLabel, type CalendarEvent } from "@/lib/events";
import { conversationTitle, type ConversationSummary } from "@/lib/messages";
import { cn } from "@/lib/utils";
import { JOIN_LOOK } from "./CallParts";
import { useCall } from "./CallProvider";

const WHO = "Les membres de la discussion les reçoivent.";

/** A new meeting: the next half hour, for 30 minutes. */
function nextSlot(): { start: string; end: string } {
  const at = Math.ceil((Date.now() + 5 * 60_000) / 1_800_000) * 1_800_000;
  return { start: toHotelDateTimeValue(at), end: toHotelDateTimeValue(at + 1_800_000) };
}

/**
 * Plans a meeting in a conversation, or changes one (its author, the whole series): its
 * guests are the conversation's members; they see it in their calendar, get its rappels,
 * and their apps ring when it starts.
 */
export function PlanMeetingSheet({
  conversationId: fixed,
  conversations = [],
  event,
  onClose,
}: {
  /** Null: picked in the form, among `conversations` (« + » of the Messages page). */
  conversationId: number | null;
  conversations?: readonly ConversationSummary[];
  event: CalendarEvent | null;
  onClose: () => void;
}) {
  const id = useId();
  const flash = useFlash();
  const router = useRouter();
  const [pending, run] = useTransition();
  const initial = event ? eventFormValues({ starts_at: event.event_starts_at, ends_at: event.event_ends_at, all_day: false }) : nextSlot();
  const [title, setTitle] = useState(event?.title ?? "");
  const [note, setNote] = useState(event?.note ?? "");
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);
  const [repeat, setRepeat] = useState(() => repeatState(event?.recurrence ?? null, initial.start.slice(0, 10)));
  const [rappels, setRappels] = useState<number[]>(event?.rappels ?? [15]);
  const [error, setError] = useState("");
  const [picked, setPicked] = useState<number | undefined>(undefined);
  const conversationId = fixed ?? picked;
  const choices = fixed === null ? conversations.filter((c) => c.is_member).map((c) => ({ value: c.id, label: conversationTitle(c) })) : [];

  // a new start keeps the meeting's length
  const changeStart = (value: string) => {
    if (value && start && end > start) {
      const length = Date.parse(`${end}:00Z`) - Date.parse(`${start}:00Z`);
      setEnd(new Date(Date.parse(`${value}:00Z`) + length).toISOString().slice(0, 16));
    }
    setStart(value);
  };
  const recurrence = toRecurrence(repeat);
  const valid =
    conversationId !== undefined &&
    title.trim() &&
    start &&
    end > start &&
    (repeat.freq !== "week" || repeat.weekdays.length > 0) &&
    (repeat.end !== "until" || (repeat.until && repeat.until >= start.slice(0, 10))) &&
    (repeat.end !== "count" || Number(repeat.count) >= 1);

  const save = () =>
    run(async () => {
      if (conversationId === undefined) return;
      const res = await planMeeting(conversationId, event?.id ?? null, { title, note, start, end, recurrence, rappels });
      if (!res.success) return setError(res.error);
      flash("success", event ? "Réunion modifiée : les membres sont prévenus." : "Réunion planifiée : les membres sont prévenus.");
      onClose();
      if (fixed === null) router.push(`/messages/${conversationId}`);
      else router.refresh();
    });

  return (
    <ResponsiveSheet
      open
      onOpenChange={(o) => !o && onClose()}
      title={event ? "Modifier la réunion" : "Planifier une réunion"}
      description="Avec les membres de la discussion : elle entre dans leur agenda et leur application sonne à l’heure."
      footer={
        <SheetActions onCancel={onClose}>
          <Button type="submit" form={`${id}-form`} variant="primary" isLoading={pending} loadingText="Enregistrement" disabled={!valid} className="justify-center">
            {event ? "Enregistrer" : "Planifier"}
          </Button>
        </SheetActions>
      }
    >
      <form
        id={`${id}-form`}
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) save();
        }}
      >
        {fixed === null && (
          <SpringSelect<number> id={`${id}-conversation`} label="Discussion" placeholder="Choisir une discussion" options={choices} value={picked} onChange={setPicked} />
        )}
        <Field label="Titre" htmlFor={`${id}-title`}>
          <TextInput id={`${id}-title`} required autoFocus={!event && fixed !== null} maxLength={EVENT_TITLE_MAX} placeholder="Point de la semaine" value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <div className="flex flex-col gap-4">
          <DateTimeField id={`${id}-start`} label="Début" value={start} onChange={changeStart} required />
          <DateTimeField id={`${id}-end`} label="Fin" value={end} onChange={setEnd} required />
          <HotelTimeNote className="-mt-2" />
        </div>
        <RepeatFields id={id} value={repeat} firstDay={start.slice(0, 10)} onChange={setRepeat} />
        <RappelsField id={id} value={rappels} allDay={false} start={start} repeats={Boolean(recurrence)} who={WHO} onChange={setRappels} />
        <Field label="Note" htmlFor={`${id}-note`} hint="Facultatif">
          <TextArea id={`${id}-note`} maxLength={EVENT_NOTE_MAX} placeholder="Ordre du jour, documents à préparer…" value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {error && (
          <p className="rounded-lg border border-danger/40 bg-danger-subtle px-3 py-2 text-sm text-danger" role="alert">
            {error}
          </p>
        )}
      </form>
    </ResponsiveSheet>
  );
}

/**
 * One occurrence of a planned meeting, opened from the calendar: « Rejoindre » while it is
 * open, its conversation, and for its author « Modifier » and « Annuler la réunion ».
 */
export function PlannedMeetingSheet({
  event,
  me,
  inConversation = false,
  onClose,
}: {
  event: CalendarEvent;
  me: number | null;
  /** Opened from its conversation: no way « back » to it. */
  inConversation?: boolean;
  onClose: () => void;
}) {
  const flash = useFlash();
  const router = useRouter();
  const { prepare, call } = useCall();
  const [pending, run] = useTransition();
  const [editing, setEditing] = useState(false);
  const [asking, setAsking] = useState(false);
  const conversationId = event.conversation_id!;
  const mine = me !== null && event.created_by_staff_id === me;
  const open = meetingOpen(event);
  const inIt = call?.conversationId === conversationId;
  const repeats = event.recurrence ? recurrenceLabel(event.recurrence, toHotelDateTimeValue(event.event_starts_at).slice(0, 10)) : null;

  if (editing) return <PlanMeetingSheet conversationId={conversationId} event={event} onClose={onClose} />;

  const cancel = (occurrence: string | null) =>
    run(async () => {
      const res = await cancelPlannedMeeting(event.id, occurrence);
      if (!res.success) return flash("danger", res.error);
      flash("success", occurrence ? "Cette occurrence est annulée : les membres sont prévenus." : "Réunion annulée : les membres sont prévenus.");
      onClose();
      router.refresh();
    });
  const join = () => {
    prepare({ meetingId: null, conversationId, plan: { eventId: event.id, occurrence: event.starts_at } });
    onClose();
    if (!inConversation) router.push(`/messages/${conversationId}`);
  };

  return (
    <ResponsiveSheet
      open
      onOpenChange={(o) => !o && onClose()}
      title={event.title}
      description={plannedWhen(event)}
      footer={
        asking ? (
          <div className="flex w-full flex-col gap-2">
            <p className="text-sm text-fg-secondary">Annuler :</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <Button type="button" variant="ghost" onClick={() => setAsking(false)} disabled={pending}>
                Retour
              </Button>
              <Button type="button" variant="destructive" isLoading={pending} onClick={() => cancel(event.starts_at)} className="justify-center">
                Cette fois
              </Button>
              <Button type="button" variant="destructive" isLoading={pending} onClick={() => cancel(null)} className="justify-center">
                Toute la série
              </Button>
            </div>
          </div>
        ) : (
          <SheetActions onCancel={onClose} cancelLabel="Fermer">
            {open && !inIt ? (
              <Button type="button" onClick={join} leftIcon={<Video className="size-4" aria-hidden />} className={cn(JOIN_LOOK, "justify-center")}>
                Rejoindre
              </Button>
            ) : inConversation ? null : (
              <ButtonLink href={`/messages/${conversationId}`} variant="primary" leftIcon={<MessageSquareText className="size-4" aria-hidden />} className="justify-center">
                Ouvrir la discussion
              </ButtonLink>
            )}
          </SheetActions>
        )
      }
    >
      <dl className="flex flex-col gap-3 text-sm">
        <Detail icon={<Video className="size-4" aria-hidden />} label="Réunion vidéo">
          Avec les membres de la discussion{open ? " · ouverte maintenant" : ""}
        </Detail>
        {repeats && (
          <Detail icon={<Repeat className="size-4" aria-hidden />} label="Se répète">
            {repeats}
          </Detail>
        )}
        {event.note && (
          <Detail icon={<CalendarClock className="size-4" aria-hidden />} label="Note">
            <span className="whitespace-pre-wrap">{event.note}</span>
          </Detail>
        )}
        {event.rappels.length > 0 && (
          <Detail icon={<Bell className="size-4" aria-hidden />} label="Rappels">
            {event.rappels.map((m) => rappelLabel(m, false).toLowerCase()).join(", ")}
          </Detail>
        )}
        {event.by_name && <p className="text-xs text-fg-muted">Planifiée par {event.by_name}</p>}
        {mine && !asking && (
          <div className="flex flex-wrap gap-2">
            <Button type="button" variant="outline" size="sm" onClick={() => setEditing(true)} disabled={pending} leftIcon={<Pencil className="size-4" aria-hidden />}>
              Modifier
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={() => (event.recurrence ? setAsking(true) : cancel(null))}
              isLoading={pending}
              leftIcon={<Trash2 className="size-4" aria-hidden />}
              className="text-danger hover:bg-danger-subtle"
            >
              Annuler la réunion
            </Button>
          </div>
        )}
      </dl>
    </ResponsiveSheet>
  );
}
