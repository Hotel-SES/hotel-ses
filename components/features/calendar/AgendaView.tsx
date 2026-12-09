"use client";

import { HotelTimeNote } from "@/components/app/HotelTimeNote";
import { useId, useMemo, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Bell, Briefcase, CalendarDays, ChevronLeft, ChevronRight, Coffee, Pencil, Plane, Plus, Repeat, Trash2 } from "lucide-react";
import { ResponsiveSheet, SheetActions } from "@/components/app/ResponsiveSheet";
import { Button } from "@/components/ui/button";
import { DateTimeField } from "@/components/features/DateTimeField";
import { Field, Segmented, Select, TextArea, TextInput } from "@/components/features/Forms";
import { PageStack, Panel } from "@/components/features/Panel";
import { useActions, useSyncedState } from "@/hooks/useActions";
import { ABSENCE_LABEL, AGENDA_VIEW_COOKIE, MONTH_NAMES, WEEKDAY_NAMES, WEEKDAY_SHORT, addDays, addMonths, formatDay, formatHours, weekdayOf, type DayPlan } from "@/lib/calendar";
import { formatTime, toHotelDateTimeValue } from "@/lib/datetime";
import { REMINDER_NOTE_MAX, REMINDER_TITLE_MAX, reminderDay, type Reminder } from "@/lib/reminders";
import { AvatarStack } from "@/components/ui/avatar-stack";
import { CHECK_CIRCLE, CheckMark, checkCircle } from "@/components/ui/check-circle";
import { cn } from "@/lib/utils";
import { addReminder, deleteReminder, setReminderDone, updateReminder } from "@/app/reminder-actions";
import { addEvent, deleteEvent, updateEvent, type EventSeen } from "@/app/event-actions";
import { useServices } from "@/components/app/HotelLists";
import { CALENDAR_LAYER_LABEL, EVENT_STATUS_LABEL, canCreateEvents, eventDays, eventShown, occurrenceKey, rappelAt, visibleLayers, type CalendarEvent, type CalendarLayer, type EventRights } from "@/lib/events";
import type { ChannelItem } from "@/lib/lists";
import { EventSheet } from "./EventSheet";

export type AgendaViewId = "week" | "month";

/** The event as this screen shows it: a change or delete is refused if it no longer is (app/event-actions.ts). */
const eventSeen = (e: CalendarEvent): EventSeen => ({
  layer: e.layer,
  department: e.department,
  title: e.title,
  note: e.note,
  starts_at: e.event_starts_at,
  ends_at: e.event_ends_at,
  all_day: e.all_day,
  recurrence: e.recurrence,
  status: e.status,
  channel: e.channel,
  people: e.people.map((p) => p.id),
  departments: e.departments,
  rappels: e.rappels,
});

/**
 * How each shared layer is drawn: hotel, service and marketing events apart at a glance
 * (« Moi » is the brand). Their own hues, not the status colours (app/globals.css
 * --layer-*); text stays in the text colour, the hue marks the line.
 */
const LAYER_TONE = {
  hotel: { dot: "bg-layer-hotel", chip: "border-l-2 border-layer-hotel bg-layer-hotel/10 text-fg" },
  service: { dot: "bg-layer-service", chip: "border-l-2 border-layer-service bg-layer-service/10 text-fg" },
  marketing: { dot: "bg-layer-marketing", chip: "border-l-2 border-layer-marketing bg-layer-marketing/10 text-fg" },
} as const;

/** An upcoming event the « Nouveau rappel » form can tie the rappel to. */
interface EventChoice {
  value: string;
  label: string;
  description: string;
  event: { id: number; occurrence: string };
  /** an hour before (8:00 that day when all-day), or null once that has passed */
  at: string | null;
}

/** What « Me le rappeler » opens: a reminder about one occurrence of an event. */
interface ReminderForm {
  reminder: Reminder | null;
  at: string;
  title?: string;
  event?: { id: number; occurrence: string };
}

const VIEW_OPTIONS: { value: AgendaViewId; label: string }[] = [
  { value: "week", label: "Semaine" },
  { value: "month", label: "Mois" },
];

const firstName = (name: string | null) => name?.split(" ")[0] ?? "un ancien collaborateur";

/**
 * The calendar, for everyone, by week or month, in layers one switches on and off:
 * « Moi » (one's own work time, as the service's planning has it, and reminders, one's
 * own, left by a colleague or left for one), « Services » (events of one's service;
 * every service for HR and direction), « Hôtel » (events for everyone) and, for
 * direction, « Marketing ». A reminder becomes a notification when it falls due; an
 * event, at each of its rappels (each occurrence of a recurring one).
 */
export function AgendaView({
  view,
  date,
  dates,
  today,
  agenda,
  people,
  colleagues,
  channels,
  layers,
  rights,
  openEvent,
}: {
  view: AgendaViewId;
  date: string;
  dates: string[];
  today: string;
  agenda: { staffId: number | null; reminders: Reminder[]; events: CalendarEvent[]; work: Record<string, DayPlan> };
  /** Colleagues one may leave a reminder for; empty when the role may not. */
  people: { id: number; full_name: string }[];
  /** Colleagues an event may concern; empty when one may write no event. */
  colleagues: { id: number; full_name: string }[];
  /** Channels of marketing events; empty for those who do not see that layer. */
  channels: ChannelItem[];
  /** The layers shown (URL `layers`). */
  layers: CalendarLayer[];
  rights: EventRights;
  /** An event to open (from a notification's link). */
  openEvent: number | null;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { run, flash, refused, isPending } = useActions();
  const [loading, startLoading] = useTransition();
  const [form, setForm] = useState<ReminderForm | null>(null);
  // the month on a narrow screen: the day whose items are listed under the grid
  const [picked, setPicked] = useState<string | null>(null);
  const [eventForm, setEventForm] = useState<{ event: CalendarEvent | null; day: string } | null>(() => {
    // a notification's link: that event, its occurrence on the date given when it repeats
    const matching = openEvent ? agenda.events.filter((e) => e.id === openEvent) : [];
    const event = matching.find((e) => eventDays(e).includes(date)) ?? matching[0];
    return event ? { event, day: date } : null;
  });
  const shownLayers = visibleLayers(rights);
  const serviceName = useServices().name;
  const me = agenda.staffId;
  const mine = layers.includes("mine");
  const eventsByDay = useMemo(() => {
    const map = new Map<string, CalendarEvent[]>();
    for (const e of agenda.events) {
      if (!eventShown(e, layers, rights)) continue;
      for (const day of eventDays(e)) map.set(day, [...(map.get(day) ?? []), e]);
    }
    return map;
  }, [agenda.events, layers, rights]);
  const eventChoices = useMemo<EventChoice[]>(() => {
    const now = Date.now();
    return agenda.events
      .filter((e) => eventShown(e, layers, rights) && Date.parse(e.starts_at) > now)
      .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))
      .map((e) => {
        const at = rappelAt(e.starts_at, e.all_day, e.all_day ? 0 : 60);
        return {
          value: occurrenceKey(e),
          label: e.title,
          description: `${formatDay(toHotelDateTimeValue(e.starts_at).slice(0, 10))}${e.all_day ? "" : ` à ${formatTime(e.starts_at)}`}`,
          event: { id: e.id, occurrence: e.starts_at },
          at: at > now ? toHotelDateTimeValue(at) : null,
        };
      });
  }, [agenda.events, layers, rights]);
  // ticking or removing an item shows at once; the next server data replaces this copy
  const [reminders, setReminders] = useSyncedState(agenda.reminders);
  const byDay = useMemo(() => {
    const map = new Map<string, Reminder[]>();
    for (const r of reminders) map.set(reminderDay(r), [...(map.get(reminderDay(r)) ?? []), r]);
    return map;
  }, [reminders]);

  const go = (change: { view?: AgendaViewId; date?: string; layers?: string }) => {
    if (change.view) document.cookie = `${AGENDA_VIEW_COOKIE}=${change.view}; path=/; max-age=31536000; samesite=lax`;
    const next = new URLSearchParams(searchParams);
    next.delete("event");
    for (const [key, value] of Object.entries(change)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    startLoading(() => router.push(`${pathname}?${next.toString()}`, { scroll: false }));
  };
  const step = (direction: 1 | -1) => go({ date: view === "week" ? addDays(date, 7 * direction) : addMonths(date, direction) });
  const title = view === "week" ? `Semaine du ${formatDay(dates[0])} au ${formatDay(dates[6])}` : `${MONTH_NAMES[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`;

  // a layer on or off; all of them on: no parameter. At least one stays on.
  const toggleLayer = (layer: CalendarLayer) => {
    const next = layers.includes(layer) ? layers.filter((l) => l !== layer) : [...layers, layer];
    if (!next.length) return;
    go({ layers: next.length === shownLayers.length ? "" : shownLayers.filter((l) => next.includes(l)).join(",") });
  };

  const save = (action: () => Promise<{ success: boolean; error?: string; stale?: true }>, done?: string, undoOptimistic?: () => void) =>
    run(async () => {
      const res = await action();
      if (!res.success) {
        undoOptimistic?.();
        // out of date: the sheet holds the old version, and saving it again would be refused
        // again; it closes so the calendar, reloaded, shows the current one to open anew
        if (res.stale) {
          setForm(null);
          setEventForm(null);
        }
        return refused(res, res.error || "Impossible d’enregistrer.");
      }
      setForm(null);
      setEventForm(null);
      if (done) flash("success", done);
      router.refresh();
    });

  // a new reminder: on the day looked at, at the next round hour (9:00 on another day)
  const newAt = (day: string) => {
    const hour = day === today ? Math.min(Number(formatTime(Date.now()).slice(0, 2)) + 1, 23) : 9;
    return `${day}T${String(hour).padStart(2, "0")}:00`;
  };
  // « Me le rappeler »: an hour before (8:00 that day for an all-day event); once that has passed, the next round hour
  const remindMe = (e: CalendarEvent) => {
    const at = rappelAt(e.starts_at, e.all_day, e.all_day ? 0 : 60);
    setEventForm(null);
    setForm({ reminder: null, at: at > Date.now() ? toHotelDateTimeValue(at) : newAt(today), title: e.title, event: { id: e.id, occurrence: e.starts_at } });
  };

  // the month on a narrow screen lists one day under the grid: the one tapped, else today, else the 1st
  const pickedDay = picked && dates.includes(picked) ? picked : dates.includes(today) && today.startsWith(date.slice(0, 7)) ? today : `${date.slice(0, 7)}-01`;

  /** One day of the agenda: its events, one's work time, the reminders, « ajouter un rappel ». */
  const dayRow = (day: string) => {
    const reminders = mine ? (byDay.get(day) ?? []) : [];
    const events = eventsByDay.get(day) ?? [];
    return (
      // on a phone a narrower date column leaves the day's lines room for their words
      <li key={day} className={cn("flex gap-3 p-3 sm:gap-4 sm:p-4", day === today && "bg-surface-hover/50")}>
        <div className="w-10 shrink-0 text-center sm:w-12">
          <p className="text-xs font-medium text-fg-muted">{WEEKDAY_SHORT[weekdayOf(day) - 1]}</p>
          <p className={cn("mx-auto mt-0.5 grid size-9 place-items-center rounded-full text-lg font-semibold tabular-nums", day === today ? "bg-brand text-brand-foreground" : "text-fg")}>{Number(day.slice(8))}</p>
        </div>
        <div className="flex min-w-0 flex-1 flex-col justify-center gap-2">
          {events.map((e) => (
            <EventLine key={occurrenceKey(e)} event={e} day={day} serviceName={serviceName} onOpen={() => setEventForm({ event: e, day })} />
          ))}
          {mine && agenda.work[day] && <WorkLine plan={agenda.work[day]} />}
          {reminders.map((r) => (
            <ReminderLine
              key={r.id}
              reminder={r}
              me={me}
              pending={isPending}
              onToggle={() => {
                const before = reminders;
                save(
                  () => {
                    setReminders((prev) => prev.map((x) => (x.id === r.id ? { ...x, done_at: r.done_at ? null : new Date().toISOString() } : x)));
                    return setReminderDone(r.id, !r.done_at);
                  },
                  undefined,
                  () => setReminders(before)
                );
              }}
              onEdit={() => setForm({ reminder: r, at: toHotelDateTimeValue(r.remind_at) })}
              event={r.event_id ? agenda.events.find((e) => e.id === r.event_id && (!r.occurrence_start || e.starts_at === new Date(r.occurrence_start).toISOString())) : undefined}
              onOpenEvent={(e) => setEventForm({ event: e, day })}
              onDelete={() => {
                const before = reminders;
                save(
                  () => {
                    setReminders((prev) => prev.filter((x) => x.id !== r.id));
                    return deleteReminder(r.id);
                  },
                  "Calendrier éditorial supprimé.",
                  () => setReminders(before)
                );
              }}
            />
          ))}
          <button
            type="button"
            onClick={() => setForm({ reminder: null, at: newAt(day) })}
            className="focus-ring flex h-8 w-fit items-center gap-2 rounded-md px-2 text-xs text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
          >
            <Plus className="size-3.5" aria-hidden />
            {reminders.length || events.length ? "Ajouter au calendrier éditorial" : "Rien de prévu · ajouter au calendrier éditorial"}
          </button>
        </div>
      </li>
    );
  };

  return (
    <PageStack>
      <Panel
        title={<span className="first-letter:uppercase">{title}</span>}
        description={
          <>
            {/* on a phone the title says enough: the sentence would take two lines */}
            <span className="hidden sm:inline">Vos horaires et votre calendrier éditorial, les événements de votre service et ceux de l’hôtel.</span>
            <HotelTimeNote inline />
          </>
        }
        icon={<CalendarDays />}
        actionsClassName="w-full sm:w-auto"
        actions={
          // two groups: moving through time, then creating. On a phone both share one row
          // (375px screen): « Aujourd’hui » shows as today's date and « Rappel » as its bell.
          <div className="flex w-full items-center justify-between gap-2 sm:w-auto sm:justify-start">
            <div className="flex items-center gap-1">
              <Button variant="outline" size="touch" onClick={() => step(-1)} aria-label="Période précédente" className="px-3">
                <ChevronLeft className="size-4" aria-hidden />
              </Button>
              <Button variant="outline" size="touch" onClick={() => go({ date: today })} disabled={dates.includes(today)} aria-label="Aujourd’hui" title="Aujourd’hui" className="px-3 sm:px-3">
                <span aria-hidden className="grid size-5 place-items-center rounded-[5px] border-[1.5px] border-current text-xs font-semibold leading-none tabular-nums sm:hidden">
                  {Number(today.slice(8))}
                </span>
                <span aria-hidden className="hidden sm:inline">Aujourd’hui</span>
              </Button>
              <Button variant="outline" size="touch" onClick={() => step(1)} aria-label="Période suivante" className="px-3">
                <ChevronRight className="size-4" aria-hidden />
              </Button>
            </div>
            <div className="flex items-center gap-1">
              {/* the event is the main thing (a reminder can hang on it); whoever cannot create
                  events has only « Rappel », which is then the main button */}
              <Button
                variant={canCreateEvents(rights) ? "secondary" : "primary"}
                size="touch"
                onClick={() => setForm({ reminder: null, at: newAt(dates.includes(today) ? today : dates[0]) })}
                aria-label="Nouveau calendrier éditorial"
                title="Nouveau calendrier éditorial"
                leftIcon={canCreateEvents(rights) ? <Bell className="size-4" aria-hidden /> : <Plus className="size-4" aria-hidden />}
                className={cn("justify-center", canCreateEvents(rights) && "gap-0 px-3 sm:gap-2 sm:px-3")}
              >
                {/* beside « Événement » a phone shows only the bell (no gap for the hidden word) */}
                <span aria-hidden className={cn(canCreateEvents(rights) && "hidden sm:inline")}>Calendrier éditorial</span>
              </Button>
              {canCreateEvents(rights) && (
                <Button
                  variant="primary"
                  size="touch"
                  onClick={() => setEventForm({ event: null, day: dates.includes(today) ? today : dates[0] })}
                  leftIcon={<Plus className="size-4" aria-hidden />}
                  className="justify-center"
                >
                  Événement
                </Button>
              )}
            </div>
          </div>
        }
      >
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="w-full sm:w-56">
            <Segmented label="Vue" hideLabel value={view} onChange={(v) => go({ view: v })} options={VIEW_OPTIONS} />
          </div>
          {/* on a phone the four layers fit one row (375px screen) */}
          <div role="group" aria-label="Afficher" className="flex flex-wrap gap-1 sm:gap-2">
            {shownLayers.map((layer) => {
              const on = layers.includes(layer);
              return (
                <button
                  key={layer}
                  type="button"
                  role="checkbox"
                  aria-checked={on}
                  onClick={() => toggleLayer(layer)}
                  className={cn(
                    "focus-ring flex h-8 items-center gap-2 rounded-full border px-2 text-xs transition-colors sm:h-9 sm:gap-2 sm:px-3 sm:text-sm",
                    on ? "border-border-strong bg-surface-raised font-medium text-fg" : "border-border text-fg-muted hover:text-fg"
                  )}
                >
                  <span className={cn("size-2.5 rounded-full", layer === "mine" ? "bg-brand" : LAYER_TONE[layer].dot, !on && "opacity-40")} aria-hidden />
                  {CALENDAR_LAYER_LABEL[layer]}
                </button>
              );
            })}
          </div>
        </div>

        {/* another period or view on its way: a bar along the top, the current one dims */}
        <div className="relative" aria-busy={loading}>
          {loading && (
            <span className="pointer-events-none absolute inset-x-0 -top-2 z-10 h-0.5 overflow-hidden rounded-full bg-surface-hover" aria-hidden>
              <span className="block h-full w-1/3 animate-[loading-bar_1s_ease-in-out_infinite] bg-brand" />
            </span>
          )}
          <div className={cn("transition-opacity", loading && "pointer-events-none opacity-50")}>
        {view === "week" ? (
          <ul className="flex flex-col divide-y divide-border rounded-xl border border-border">
            {dates.map((day) => dayRow(day))}
          </ul>
        ) : (
          <div className="@container">
            <MonthGrid
              dates={dates}
              month={date.slice(0, 7)}
              today={today}
              picked={pickedDay}
              eventsOf={(day) => eventsByDay.get(day) ?? []}
              remindersOf={(day) => (mine ? (byDay.get(day) ?? []) : [])}
              workOf={(day) => (mine ? agenda.work[day] : undefined)}
              onPick={(day) => go({ view: "week", date: day })}
              onSelect={setPicked}
            />
            {/* narrow: the chosen day's items, under the grid */}
            <ul className="mt-3 flex flex-col rounded-xl border border-border @xl:hidden" aria-live="polite">
              {dayRow(pickedDay)}
            </ul>
          </div>
        )}
          </div>
        </div>
      </Panel>

      {eventForm && (
        <EventSheet
          key={eventForm.event ? occurrenceKey(eventForm.event) : "new"}
          event={eventForm.event}
          day={eventForm.day}
          rights={rights}
          people={colleagues}
          channels={channels}
          me={me}
          pending={isPending}
          onClose={() => setEventForm(null)}
          onRemindMe={remindMe}
          onDelete={(scope) => {
            const gone = eventForm.event;
            if (gone) save(() => deleteEvent({ id: gone.id, scope, occurrence: gone.starts_at }, eventSeen(gone)), scope === "one" ? "Occurrence supprimée." : "Événement supprimé.");
          }}
          onSave={(input, scope) => {
            const opened = eventForm.event;
            save(
              () => (opened ? updateEvent({ id: opened.id, scope, occurrence: opened.starts_at }, input, eventSeen(opened)) : addEvent(input)),
              opened ? (scope === "one" ? "Cette occurrence est modifiée." : "Événement modifié.") : input.people.length || input.departments.length ? "Événement ajouté : les personnes concernées sont prévenues." : "Événement ajouté."
            );
          }}
        />
      )}

      {form && (
        <ReminderSheet
          key={form.reminder?.id ?? "new"}
          reminder={form.reminder}
          at={form.at}
          initialTitle={form.title}
          aboutEvent={Boolean(form.event)}
          me={me}
          people={form.event ? [] : people}
          events={form.reminder || form.event ? [] : eventChoices}
          pending={isPending}
          onClose={() => setForm(null)}
          onSave={({ event: picked, ...input }) =>
            save(
              () => {
                const event = form.event ?? picked;
                return form.reminder
                  ? updateReminder(form.reminder.id, input)
                  : addReminder({ ...input, ...(event ? { eventId: event.id, occurrenceStart: event.occurrence } : {}) });
              },
              form.reminder
                ? "Calendrier éditorial modifié."
                : input.forStaffId && input.forStaffId !== me
                  ? `Calendrier éditorial laissé à ${people.find((p) => p.id === input.forStaffId)?.full_name ?? "votre collègue"} : il ou elle est prévenu(e).`
                  : `Calendrier éditorial ajouté pour le ${formatDay(input.at.slice(0, 10))} à ${input.at.slice(11)}.`
            )
          }
        />
      )}
    </PageStack>
  );
}

/** One's own work time that day: hours, a day off, or an absence. */
function WorkLine({ plan }: { plan: DayPlan }) {
  const [icon, text] = plan.absence
    ? [<Plane key="i" className="size-4" aria-hidden />, ABSENCE_LABEL[plan.absence.kind]]
    : plan.planned
      ? [<Briefcase key="i" className="size-4" aria-hidden />, `Travail ${formatHours(plan.planned)}`]
      : [<Coffee key="i" className="size-4" aria-hidden />, "Repos"];
  return (
    <p className={cn("flex w-fit items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium", plan.absence ? "bg-warning-subtle text-warning" : plan.planned ? "bg-brand-subtle text-brand" : "bg-surface-hover text-fg-muted")}>
      {icon}
      {text}
      {plan.changed && !plan.absence && <span className="text-xs font-normal opacity-80">· modifié</span>}
      {plan.note && <span className="text-xs font-normal opacity-80">· {plan.note}</span>}
    </p>
  );
}

/** A shared event on one of its days: its time (or « Toute la journée »), its title, its layer. */
function EventLine({ event: e, day, serviceName, onOpen }: { event: CalendarEvent; day: string; serviceName: (code: string) => string; onOpen: () => void }) {
  const first = eventDays(e)[0] === day;
  const when = e.all_day ? "Toute la journée" : first ? `${formatTime(e.starts_at)} – ${formatTime(e.ends_at)}` : `jusqu’à ${formatTime(e.ends_at)}`;
  return (
    <button type="button" onClick={onOpen} className="focus-ring flex w-full items-start gap-3 rounded-lg border border-border bg-surface px-3 py-2 text-left transition-colors hover:bg-surface-hover">
      <span className={cn("mt-2 size-2.5 shrink-0 rounded-full", LAYER_TONE[e.layer].dot)} aria-hidden />
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-fg">
          <span className="mr-2 font-medium tabular-nums">{when}</span>
          {e.title}
          {(e.recurrence || e.series_id) && <Repeat className="ml-2 inline size-3.5 align-[-2px] text-fg-muted" aria-label="Se répète" />}
        </span>
        <span className="mt-0.5 block text-xs text-fg-muted">
          {e.layer === "service" && e.department ? serviceName(e.department) : e.layer === "marketing" ? `Marketing${e.status ? ` · ${EVENT_STATUS_LABEL[e.status]}` : ""}` : "Tout l’hôtel"}
          {e.departments.length > 0 && ` · ${e.departments.map(serviceName).join(", ")}`}
        </span>
      </span>
      <AvatarStack people={e.people} label="Personnes concernées" className="mt-0.5" />
    </button>
  );
}

const workShort = (plan: DayPlan) => (plan.absence ? ABSENCE_LABEL[plan.absence.kind] : plan.planned ? `${plan.planned.start}–${plan.planned.end}` : "Repos");

function ReminderLine({
  reminder: r,
  me,
  pending,
  onToggle,
  onEdit,
  onDelete,
  event,
  onOpenEvent,
}: {
  reminder: Reminder;
  me: number | null;
  pending: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
  /** The event it is about (« Me le rappeler »), when shown this period. */
  event?: CalendarEvent;
  onOpenEvent: (event: CalendarEvent) => void;
}) {
  const done = Boolean(r.done_at);
  const forMe = r.staff_id === me;
  const mine = r.created_by_staff_id === me;
  const who = forMe && !mine ? `De la part de ${r.by_name ?? "un ancien collaborateur"}` : !forMe ? `Pour ${r.for_name ?? "un ancien collaborateur"}` : null;
  return (
    <div className="flex items-start gap-2 rounded-lg border border-border bg-surface px-3 py-2">
      {forMe ? (
        <button
          type="button"
          role="checkbox"
          aria-checked={done}
          aria-label={done ? "Marquer comme à faire" : "Marquer comme fait"}
          disabled={pending}
          onClick={onToggle}
          className={cn("focus-ring mt-0.5 transition-colors", checkCircle(done), !done && "hover:border-fg-muted")}
        >
          {done && <CheckMark />}
        </button>
      ) : (
        // left for a colleague: they tick it, the author sees whether they did
        <span className={cn(CHECK_CIRCLE, "mt-0.5", done ? "border-fg-muted bg-fg-muted text-bg" : "border-dashed border-border-strong")} aria-label={done ? `${firstName(r.for_name)} l’a fait` : `En attente de ${firstName(r.for_name)}`}>
          {done && <CheckMark />}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className={cn("text-sm", done ? "text-fg-muted line-through" : "text-fg")}>
          <span className="mr-2 font-medium tabular-nums">{formatTime(r.remind_at)}</span>
          {r.title}
        </p>
        {who && <p className="mt-0.5 text-xs font-medium text-fg-secondary">{who}</p>}
        {event && (
          <button type="button" onClick={() => onOpenEvent(event)} className="focus-ring mt-0.5 flex items-center gap-1 whitespace-nowrap rounded text-xs font-medium text-brand hover:underline">
            <CalendarDays className="size-3" aria-hidden />
            Voir l’événement
          </button>
        )}
        {r.note && <p className="mt-0.5 max-w-prose whitespace-pre-wrap break-words text-sm leading-relaxed text-fg-muted">{r.note}</p>}
        {r.notified_at && !done && (
          <p className="mt-0.5 flex items-center gap-1 text-xs text-fg-muted">
            <Bell className="size-3" aria-hidden />
            Calendrier éditorial envoyé
          </p>
        )}
      </div>
      {/* stacked on a phone: side by side they took a third of the line from the title */}
      <div className="-my-1 -mr-1 flex shrink-0 flex-col gap-0.5 sm:my-0 sm:mr-0 sm:flex-row">
        {mine && (
          <Button variant="ghost" size="icon-sm" onClick={onEdit} aria-label={`Modifier le calendrier éditorial ${r.title}`} disabled={pending}>
            <Pencil className="size-4" aria-hidden />
          </Button>
        )}
        <Button variant="ghost" size="icon-sm" onClick={onDelete} aria-label={`Supprimer le calendrier éditorial ${r.title}`} disabled={pending} className="hover:bg-danger-subtle hover:text-danger">
          <Trash2 className="size-4" aria-hidden />
        </Button>
      </div>
    </div>
  );
}

function MonthGrid({
  dates,
  month,
  today,
  eventsOf,
  remindersOf,
  workOf,
  onPick,
  picked,
  onSelect,
}: {
  dates: string[];
  month: string;
  today: string;
  eventsOf: (day: string) => CalendarEvent[];
  remindersOf: (day: string) => Reminder[];
  workOf: (day: string) => DayPlan | undefined;
  /** Wide: a day opens its week. */
  onPick: (day: string) => void;
  /** The day listed under the grid on a narrow screen. */
  picked: string;
  /** Narrow (under 36rem): a day is chosen and listed under the grid instead. */
  onSelect: (day: string) => void;
}) {
  const grid = useRef<HTMLDivElement>(null);
  // same width as the @xl container query that swaps the cells' lines for dots
  const narrow = () => (grid.current?.clientWidth ?? 0) < 576;
  return (
    <div ref={grid} className="overflow-hidden rounded-xl border border-border">
      <div className="grid grid-cols-7 border-b border-border bg-surface-raised">
        {WEEKDAY_SHORT.map((d, i) => (
          <p key={d} className="py-2 text-center text-xs font-medium text-fg-muted" title={WEEKDAY_NAMES[i]}>
            {d}
          </p>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {dates.map((day) => {
          const open = remindersOf(day).filter((r) => !r.done_at);
          const events = eventsOf(day);
          const work = workOf(day);
          // events first, then reminders: two lines at most, then « +n »
          const lines = [
            ...events.map((e) => ({ key: `e${occurrenceKey(e)}`, text: e.all_day ? e.title : `${formatTime(e.starts_at)} ${e.title}`, tone: LAYER_TONE[e.layer].chip })),
            ...open.map((r) => ({ key: `r${r.id}`, text: `${formatTime(r.remind_at)} ${r.title}`, tone: "bg-surface-hover text-fg-secondary" })),
          ];
          const outside = !day.startsWith(month);
          return (
            <button
              key={day}
              type="button"
              onClick={() => (narrow() ? onSelect(day) : onPick(day))}
              aria-label={`${formatDay(day)}${work ? ` : ${workShort(work)}` : ""}${events.length ? ` : ${events.length} événement${events.length > 1 ? "s" : ""}` : ""}${open.length ? ` : ${open.length} ${open.length > 1 ? "calendriers éditoriaux" : "calendrier éditorial"}` : ""}`}
              aria-current={day === picked ? "date" : undefined}
              className={cn(
                "focus-ring flex min-h-14 flex-col items-center gap-1 border-b border-r border-border p-1 text-left transition-colors hover:bg-surface-hover @xl:min-h-20 @xl:items-stretch @xl:p-2 [&:nth-child(7n)]:border-r-0",
                outside && "opacity-45",
                day === picked && "@max-xl:bg-brand-subtle"
              )}
            >
              <span className={cn("grid size-6 place-items-center rounded-full text-xs font-semibold tabular-nums", day === today ? "bg-brand text-brand-foreground" : "text-fg")}>{Number(day.slice(8))}</span>
              {/* narrow: a dot for one's work (absent in orange), one per event (its layer's colour), one for reminders */}
              <span className="flex flex-wrap justify-center gap-0.5 @xl:hidden" aria-hidden>
                {work && (work.absence || work.planned) && <span className={cn("size-1.5 rounded-full", work.absence ? "bg-warning" : "bg-brand")} />}
                {events.slice(0, 3).map((e) => (
                  <span key={occurrenceKey(e)} className={cn("size-1.5 rounded-full", LAYER_TONE[e.layer].dot)} />
                ))}
                {open.length > 0 && <span className="size-1.5 rounded-full bg-fg-muted" />}
              </span>
              {work && (
                <span className={cn("hidden truncate rounded px-1 text-xs font-medium tabular-nums @xl:block", work.absence ? "bg-warning-subtle text-warning" : work.planned ? "bg-brand-subtle text-brand" : "text-fg-muted")} aria-hidden>
                  {workShort(work)}
                </span>
              )}
              {lines.slice(0, 2).map((line) => (
                <span key={line.key} className={cn("hidden truncate rounded px-1 text-xs @xl:block", line.tone)} aria-hidden>
                  {line.text}
                </span>
              ))}
              {lines.length > 2 && (
                <span className="hidden text-xs text-fg-muted @xl:block" aria-hidden>
                  +{lines.length - 2}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function ReminderSheet({
  reminder,
  at: initialAt,
  initialTitle,
  aboutEvent,
  me,
  people,
  events,
  pending,
  onClose,
  onSave,
}: {
  reminder: Reminder | null;
  at: string;
  /** « Me le rappeler »: the event's title. */
  initialTitle?: string;
  aboutEvent?: boolean;
  me: number | null;
  people: { id: number; full_name: string }[];
  /** upcoming events a new rappel can be tied to */
  events: EventChoice[];
  pending: boolean;
  onClose: () => void;
  onSave: (input: { title: string; note: string; at: string; forStaffId: number | null; event: EventChoice["event"] | null }) => void;
}) {
  const id = useId();
  const [title, setTitle] = useState(reminder?.title ?? initialTitle ?? "");
  const [note, setNote] = useState(reminder?.note ?? "");
  const [at, setAt] = useState(initialAt);
  const [forWhom, setForWhom] = useState("me");
  const [eventKey, setEventKey] = useState("none");
  const picked = events.find((e) => e.value === eventKey) ?? null;
  const eventOptions = useMemo(() => [{ value: "none", label: "Aucun", description: "Sans événement" }, ...events], [events]);
  const pickEvent = (key: string) => {
    const next = events.find((e) => e.value === key) ?? null;
    // the title follows the event unless the person typed their own
    if (!title.trim() || title === picked?.label) setTitle(next?.label ?? "");
    if (next?.at) setAt(next.at);
    // a rappel tied to an event is for oneself, as « Me le rappeler »
    if (next) setForWhom("me");
    setEventKey(key);
  };
  const forOptions = useMemo(
    () => [{ value: "me", label: "Moi" }, ...people.filter((p) => p.id !== me).map((p) => ({ value: String(p.id), label: p.full_name }))],
    [people, me]
  );
  const forStaffId = forWhom === "me" ? null : Number(forWhom);
  const tiedToEvent = aboutEvent || Boolean(picked);
  return (
    <ResponsiveSheet
      open
      onOpenChange={(o) => !o && onClose()}
      title={reminder ? "Modifier le calendrier éditorial" : aboutEvent ? "Me le rappeler" : "Nouveau calendrier éditorial"}
      description={
        forStaffId
          ? "Le calendrier éditorial apparaît aussi dans son agenda ; la personne est prévenue maintenant, puis à l’heure choisie."
          : tiedToEvent
            ? "Un calendrier éditorial pour vous seul, lié à cet événement : une notification à l’heure choisie."
            : "Vous recevez une notification à l’heure choisie."
      }
      footer={
        <SheetActions onCancel={onClose}>
          <Button type="submit" form={`${id}-form`} variant="primary" isLoading={pending} loadingText="Enregistrement" disabled={!title.trim() || !at} className="justify-center">
            {reminder ? "Enregistrer" : forStaffId ? "Laisser le calendrier éditorial" : "Ajouter le calendrier éditorial"}
          </Button>
        </SheetActions>
      }
    >
      <form
        id={`${id}-form`}
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (title.trim() && at) onSave({ title, note, at, forStaffId, event: picked?.event ?? null });
        }}
      >
        {!reminder && events.length > 0 && (
          <Field label="Événement" htmlFor={`${id}-event`} hint="Facultatif">
            <Select id={`${id}-event`} value={eventKey} options={eventOptions} onChange={pickEvent} />
          </Field>
        )}
        {!reminder && !picked && people.length > 0 && (
          <Field label="Pour" htmlFor={`${id}-for`}>
            <Select id={`${id}-for`} value={forWhom} options={forOptions} onChange={setForWhom} />
          </Field>
        )}
        <Field label={forStaffId ? "Lui rappeler de" : "Me rappeler de"} htmlFor={`${id}-title`}>
          <TextInput id={`${id}-title`} required autoFocus maxLength={REMINDER_TITLE_MAX} placeholder="ex. Appeler le fournisseur de linge" value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <DateTimeField id={`${id}-at`} label="Quand" value={at} onChange={setAt} required />
        <HotelTimeNote className="-mt-2" />
        <Field label="Note" htmlFor={`${id}-note`} hint="Facultatif">
          <TextArea id={`${id}-note`} maxLength={REMINDER_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </form>
    </ResponsiveSheet>
  );
}
