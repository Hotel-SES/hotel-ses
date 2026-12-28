"use client";

import { HotelTimeNote } from "@/components/app/HotelTimeNote";
import { useId, useMemo, useRef, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Bell, CalendarDays, CalendarPlus, Check, Pencil, Plus, Repeat, SlidersHorizontal, Trash2 } from "lucide-react";
import { ResponsiveSheet, SheetActions } from "@/components/app/ResponsiveSheet";
import { Button } from "@/components/ui/button";
import { DateTimeField } from "@/components/features/DateTimeField";
import { Field, Select, TextArea, TextInput } from "@/components/features/Forms";
import { PageStack } from "@/components/features/Panel";
import { Card, CardGrid, Line, Lines, MenuItem, PeriodNav, Section } from "@/components/features/PageParts";
import { OriginDropdown } from "@/components/ui/origin-dropdown";
import { TabBar } from "@/components/ui/tab-bar";
import { plural } from "@/lib/format";
import { useActions, useSyncedState } from "@/hooks/useActions";
import { ABSENCE_LABEL, AGENDA_VIEW_COOKIE, MONTH_NAMES, WEEKDAY_NAMES, WEEKDAY_SHORT, addDays, addMonths, formatDay, formatDayTitle, formatSpan, shortHours, weekdayOf, type DayPlan } from "@/lib/calendar";
import { formatTime, toHotelDateTimeValue } from "@/lib/datetime";
import { REMINDER_NOTE_MAX, REMINDER_TITLE_MAX, reminderDay, type Reminder } from "@/lib/reminders";
import { AvatarStack } from "@/components/ui/avatar-stack";
import { cn } from "@/lib/utils";
import { addReminder, deleteReminder, setReminderDone, updateReminder } from "@/app/reminder-actions";
import { addEvent, deleteEvent, updateEvent, type EventSeen } from "@/app/event-actions";
import { useServices } from "@/components/app/HotelLists";
import { CALENDAR_LAYER_LABEL, EVENT_STATUS_LABEL, canCreateEvents, eventDays, eventShown, occurrenceKey, rappelAt, visibleLayers, type CalendarEvent, type CalendarLayer, type EventRights } from "@/lib/events";
import type { ChannelItem } from "@/lib/lists";
import { EventSheet, channelName } from "./EventSheet";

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

/** « Moi » and a video meeting beside the shared layers: what an item of the calendar is marked with. */
type Mark = "mine" | CalendarEvent["layer"];

/** Each layer's own hue, not a status colour (app/globals.css --layer-*); « Moi » is the brand. */
const MARK_DOT: Record<Mark, string> = { mine: "bg-brand", hotel: "bg-layer-hotel", service: "bg-layer-service", marketing: "bg-layer-marketing", meeting: "bg-layer-meeting" };
// the hue mixed into the text colour stays readable on its own tint, light or dark
const MARK_BADGE: Record<Mark, string> = {
  mine: "bg-surface-hover text-fg-secondary",
  hotel: "bg-layer-hotel/15 text-[color-mix(in_srgb,var(--layer-hotel)_60%,var(--text-primary))]",
  service: "bg-layer-service/15 text-[color-mix(in_srgb,var(--layer-service)_60%,var(--text-primary))]",
  marketing: "bg-layer-marketing/15 text-[color-mix(in_srgb,var(--layer-marketing)_60%,var(--text-primary))]",
  meeting: "bg-layer-meeting/15 text-[color-mix(in_srgb,var(--layer-meeting)_60%,var(--text-primary))]",
};

/** One thing on one day: work time, an event or a reminder, ready to show as a card or a line. */
interface Item {
  key: string;
  mark: Mark;
  badge: string;
  title: string;
  /** "07:00–15:00", "11:00", "Journée". */
  when: string;
  detail: string;
  done?: boolean;
  repeats?: boolean;
  people?: CalendarEvent["people"];
  onOpen?: () => void;
  /** The card's one button. */
  action?: { label: string; run: () => void };
}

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

const VIEW_OPTIONS: { id: AgendaViewId; label: string }[] = [
  { id: "week", label: "Semaine" },
  { id: "month", label: "Mois" },
];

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
  editorial = false,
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
  /** The editorial calendar: marketing events only, called publications; no reminders, no layers. */
  editorial?: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { run, flash, refused, isPending } = useActions();
  const [loading, startLoading] = useTransition();
  const [form, setForm] = useState<ReminderForm | null>(null);
  /** The reminder whose details are open. */
  const [reminderId, setReminderId] = useState<number | null>(null);
  /** The day looked at: its items come first in the week, and under the grid of a phone's month. */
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
    if (change.view && !editorial) document.cookie = `${AGENDA_VIEW_COOKIE}=${change.view}; path=/; max-age=31536000; samesite=lax`;
    const next = new URLSearchParams(searchParams);
    next.delete("event");
    for (const [key, value] of Object.entries(change)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    startLoading(() => router.push(`${pathname}?${next.toString()}`, { scroll: false }));
  };
  const step = (direction: 1 | -1) => go({ date: view === "week" ? addDays(date, 7 * direction) : addMonths(date, direction) });
  const title = view === "week" ? formatSpan(dates[0], dates[6]) : `${MONTH_NAMES[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`;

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
          setReminderId(null);
        }
        return refused(res, res.error || "Impossible d’enregistrer.");
      }
      setForm(null);
      setEventForm(null);
      setReminderId(null);
      if (done) flash("success", done);
      router.refresh();
    });

  const markReminder = (r: Reminder, done: boolean) => {
    const before = reminders;
    save(
      () => {
        setReminders((prev) => prev.map((x) => (x.id === r.id ? { ...x, done_at: done ? new Date().toISOString() : null } : x)));
        return setReminderDone(r.id, done);
      },
      undefined,
      () => setReminders(before)
    );
  };
  const removeReminder = (r: Reminder) => {
    const before = reminders;
    save(
      () => {
        setReminders((prev) => prev.filter((x) => x.id !== r.id));
        return deleteReminder(r.id);
      },
      "Rappel supprimé.",
      () => setReminders(before)
    );
  };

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

  const inView = picked && dates.includes(picked) ? picked : null;
  const pickedDay = inView ?? (view === "week" ? date : dates.includes(today) && today.startsWith(date.slice(0, 7)) ? today : `${date.slice(0, 7)}-01`);

  const eventItem = (e: CalendarEvent, day: string): Item => {
    const layer = e.layer === "service" && e.department ? serviceName(e.department) : e.layer === "meeting" ? "Réunion" : CALENDAR_LAYER_LABEL[e.layer];
    return {
      key: `e${occurrenceKey(e)}`,
      mark: e.layer,
      badge: (editorial && e.channel && channelName(channels)(e.channel)) || layer,
      title: e.title,
      when: e.all_day ? "Journée" : eventDays(e)[0] === day ? `${formatTime(e.starts_at)}–${formatTime(e.ends_at)}` : `Jusqu’à ${formatTime(e.ends_at)}`,
      detail: [e.status && EVENT_STATUS_LABEL[e.status], e.departments.map(serviceName).join(", ")].filter(Boolean).join(" · "),
      repeats: Boolean(e.recurrence || e.series_id),
      people: e.people,
      onOpen: () => setEventForm({ event: e, day }),
    };
  };
  const reminderItem = (r: Reminder): Item => ({
    key: `r${r.id}`,
    mark: "mine",
    badge: r.staff_id === me ? "Moi" : `Pour ${firstName(r.for_name)}`,
    title: r.title,
    when: formatTime(r.remind_at),
    detail: [r.staff_id === me && r.created_by_staff_id !== me && `De la part de ${r.by_name ?? "un ancien collaborateur"}`, r.note, r.done_at ? "fait" : r.notified_at && "rappel envoyé"].filter(Boolean).join(" · "),
    done: Boolean(r.done_at),
    onOpen: () => setReminderId(r.id),
    action: r.staff_id === me && !r.done_at ? { label: "Marquer comme fait", run: () => markReminder(r, true) } : undefined,
  });
  const workItem = (plan: DayPlan): Item => ({
    key: "work",
    mark: "mine",
    badge: plan.absence ? "Absent" : "Travail",
    title: plan.absence ? ABSENCE_LABEL[plan.absence.kind] : "Votre horaire",
    when: plan.absence ? "Journée" : plan.planned ? workHours(plan) : "Repos",
    detail: [plan.changed && !plan.absence && "modifié", plan.note].filter(Boolean).join(" · "),
  });
  /** Everything of a day: work time, then events and reminders by time. */
  const itemsOf = (day: string): Item[] => {
    const work = mine ? agenda.work[day] : undefined;
    const events = (eventsByDay.get(day) ?? []).map((e) => ({ at: e.all_day || eventDays(e)[0] !== day ? "" : formatTime(e.starts_at), item: eventItem(e, day) }));
    const reminders = (mine ? (byDay.get(day) ?? []) : []).map((r) => ({ at: formatTime(r.remind_at), item: reminderItem(r) }));
    return [...(work ? [workItem(work)] : []), ...[...events, ...reminders].sort((a, b) => a.at.localeCompare(b.at)).map((x) => x.item)];
  };
  /** The other days of the week without the work time (the strip has it); an event of several days once. */
  const others = (days: string[], seen: Set<string>) =>
    days.flatMap((day) =>
      itemsOf(day).flatMap((item) => {
        if (item.key === "work" || seen.has(item.key)) return [];
        seen.add(item.key);
        return [{ ...item, key: `${day}${item.key}`, when: `${WEEKDAY_SHORT[weekdayOf(day) - 1]} ${Number(day.slice(8))}`, detail: [item.when, item.detail].filter(Boolean).join(" · ") }];
      })
    );
  const dayTitle = (day: string) => (day === today ? "Aujourd’hui" : formatDayTitle(day));

  const weekList = () => {
    const chosen = itemsOf(pickedDay);
    const seen = new Set(chosen.map((i) => i.key));
    const earlier = others(dates.filter((d) => d < pickedDay), seen);
    const later = others(dates.filter((d) => d > pickedDay), seen);
    const cards = (items: Item[]) => (
      <CardGrid>
        {items.map((item) => (
          <ItemCard key={item.key} item={item} pending={isPending} />
        ))}
      </CardGrid>
    );
    return (
      <div className="flex flex-col gap-6">
        <div className="grid grid-cols-7 gap-1.5 sm:gap-2" role="tablist" aria-label="Jour de la semaine">
          {dates.map((day) => {
            const work = mine ? agenda.work[day] : undefined;
            const marks = [...new Set(itemsOf(day).filter((i) => i.key !== "work" && !i.done).map((i) => i.mark))];
            const hours = work ? (work.absence ? "Absent" : work.planned ? workHours(work) : "Repos") : "";
            return (
              <button
                key={day}
                type="button"
                role="tab"
                aria-selected={day === pickedDay}
                aria-label={`${dayTitle(day)}${hours ? `, ${hours}` : ""}`}
                onClick={() => setPicked(day)}
                className={cn("focus-ring flex min-h-18 min-w-0 flex-col items-center gap-0.5 rounded-xl border bg-surface py-2 transition-colors hover:bg-surface-hover", day === pickedDay ? "border-brand" : "border-border")}
              >
                <span className="text-xs text-fg-muted">
                  {WEEKDAY_SHORT[weekdayOf(day) - 1].slice(0, 1)}
                  <span className="max-sm:hidden">{WEEKDAY_SHORT[weekdayOf(day) - 1].slice(1)}</span>
                </span>
                <span className={cn("grid size-7 place-items-center rounded-full text-base font-semibold tabular-nums", day === today && "bg-brand text-brand-foreground")}>{Number(day.slice(8))}</span>
                {hours && (
                  <span className={cn("max-w-full truncate text-[0.6875rem] tabular-nums sm:text-xs", work?.absence ? "text-warning" : work?.planned ? "text-fg-secondary" : "text-fg-subtle")}>
                    <span className="max-lg:hidden">{hours}</span>
                    <span className="lg:hidden">{work?.planned && !work.absence ? shortHours(work.planned) : hours}</span>
                  </span>
                )}
                <Dots marks={marks} />
              </button>
            );
          })}
        </div>
        <Section title={dayTitle(pickedDay)}>{chosen.length ? cards(chosen) : <p className="text-sm text-fg-muted">Rien de prévu.</p>}</Section>
        {earlier.length > 0 && <Section title="Plus tôt cette semaine">{cards(earlier)}</Section>}
        {later.length > 0 && <Section title="Plus tard cette semaine">{cards(later)}</Section>}
      </div>
    );
  };

  const newReminder = () => setForm({ reminder: null, at: newAt(pickedDay) });
  const newEvent = () => setEventForm({ event: null, day: pickedDay });
  const mayAddEvent = editorial ? rights.manage : canCreateEvents(rights);
  const addButton = (onClick: () => void, menu?: { open: boolean; panelId: string }) => (
    <Button variant="primary" size="touch" onClick={onClick} {...(menu && { "aria-haspopup": "menu", "aria-expanded": menu.open, "aria-controls": menu.panelId })} aria-label="Ajouter" className="max-[379px]:gap-0 max-[379px]:px-2.5" leftIcon={<Plus className="size-4" aria-hidden />}>
      <span className="max-[379px]:hidden">Ajouter</span>
    </Button>
  );
  const reminder = reminders.find((r) => r.id === reminderId);

  return (
    <PageStack>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <PeriodNav title={title} onStep={step} onToday={dates.includes(today) ? undefined : () => go({ date: today })} />
          <div className="ml-auto flex items-center gap-2">
            {!editorial && (
              <OriginDropdown
                align="end"
                panelLabel="Afficher"
                panelClassName="p-1.5"
                trigger={({ open, toggle, panelId }) => (
                  <Button
                    variant="outline"
                    size="touch"
                    onClick={toggle}
                    aria-haspopup="menu"
                    aria-expanded={open}
                    aria-controls={panelId}
                    aria-label="Filtrer"
                    className="max-sm:gap-0 max-sm:px-2.5"
                    leftIcon={<SlidersHorizontal className="size-4" aria-hidden />}
                  >
                    <span className="max-sm:hidden">Filtrer</span>
                    {layers.length < shownLayers.length && <span className="ml-1 tabular-nums">({layers.length})</span>}
                  </Button>
                )}
              >
                {() =>
                  shownLayers.map((layer) => {
                    const on = layers.includes(layer);
                    return (
                      <MenuItem key={layer} checked={on} onClick={() => toggleLayer(layer)} icon={<span className={cn("size-2.5 rounded-full", MARK_DOT[layer], !on && "opacity-30")} aria-hidden />}>
                        {CALENDAR_LAYER_LABEL[layer]}
                      </MenuItem>
                    );
                  })
                }
              </OriginDropdown>
            )}
            {editorial ? (
              mayAddEvent && addButton(newEvent)
            ) : mayAddEvent ? (
              <OriginDropdown align="end" panelLabel="Ajouter" panelClassName="p-1.5" trigger={({ open, toggle, panelId }) => addButton(toggle, { open, panelId })}>
                {({ close }) => (
                  <>
                    <MenuItem icon={<CalendarPlus className="size-4" aria-hidden />} onClick={() => (close(), newEvent())}>
                      Événement
                    </MenuItem>
                    <MenuItem icon={<Bell className="size-4" aria-hidden />} onClick={() => (close(), newReminder())}>
                      Rappel
                    </MenuItem>
                  </>
                )}
              </OriginDropdown>
            ) : (
              addButton(newReminder)
            )}
          </div>
        </div>
        <TabBar label="Vue" tabs={VIEW_OPTIONS} value={view} onChange={(v) => go(v === "week" && inView ? { view: v, date: inView } : { view: v })} />
        <HotelTimeNote />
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
          weekList()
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
            <div className="mt-6 @xl:hidden" aria-live="polite">
              <Section title={dayTitle(pickedDay)}>
                {itemsOf(pickedDay).length ? (
                  <Lines>
                    {itemsOf(pickedDay).map((item) => (
                      <Line
                        key={item.key}
                        title={<ItemTitle item={item} />}
                        detail={[item.when, item.detail].filter(Boolean).join(" · ")}
                        trailing={<MarkBadge item={item} />}
                        onClick={item.onOpen}
                      />
                    ))}
                  </Lines>
                ) : (
                  <p className="text-sm text-fg-muted">Rien de prévu.</p>
                )}
              </Section>
            </div>
          </div>
        )}
          </div>
        </div>

      {eventForm && (
        <EventSheet
          key={eventForm.event ? occurrenceKey(eventForm.event) : "new"}
          event={eventForm.event}
          publication={editorial}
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
            if (gone) save(() => deleteEvent({ id: gone.id, scope, occurrence: gone.starts_at }, eventSeen(gone)), scope === "one" ? "Occurrence supprimée." : editorial ? "Publication supprimée." : "Événement supprimé.");
          }}
          onSave={(input, scope) => {
            const opened = eventForm.event;
            save(
              () => (opened ? updateEvent({ id: opened.id, scope, occurrence: opened.starts_at }, input, eventSeen(opened)) : addEvent(input)),
              editorial && scope !== "one" ? (opened ? "Publication modifiée." : "Publication ajoutée.") : opened ? (scope === "one" ? "Cette occurrence est modifiée." : "Événement modifié.") : input.people.length || input.departments.length ? "Événement ajouté : les personnes concernées sont prévenues." : "Événement ajouté."
            );
          }}
        />
      )}

      {reminder && !form && (
        <ReminderDetails
          reminder={reminder}
          me={me}
          pending={isPending}
          event={reminder.event_id ? agenda.events.find((e) => e.id === reminder.event_id && (!reminder.occurrence_start || e.starts_at === new Date(reminder.occurrence_start).toISOString())) : undefined}
          onClose={() => setReminderId(null)}
          onToggle={() => markReminder(reminder, !reminder.done_at)}
          onEdit={() => {
            setReminderId(null);
            setForm({ reminder, at: toHotelDateTimeValue(reminder.remind_at) });
          }}
          onDelete={() => removeReminder(reminder)}
          onOpenEvent={(e) => {
            setReminderId(null);
            setEventForm({ event: e, day: reminderDay(reminder) });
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
                ? "Rappel modifié."
                : input.forStaffId && input.forStaffId !== me
                  ? `Rappel laissé à ${people.find((p) => p.id === input.forStaffId)?.full_name ?? "votre collègue"} : il ou elle est prévenu(e).`
                  : `Rappel ajouté pour le ${formatDay(input.at.slice(0, 10))} à ${input.at.slice(11)}.`
            )
          }
        />
      )}
    </PageStack>
  );
}

const firstName = (name: string | null) => name?.split(" ")[0] ?? "un ancien collaborateur";
const workHours = (plan: DayPlan) => (plan.planned ? `${plan.planned.start}–${plan.planned.end}` : "Repos");
const workShort = (plan: DayPlan) => (plan.absence ? ABSENCE_LABEL[plan.absence.kind] : workHours(plan));

function Dots({ marks }: { marks: readonly Mark[] }) {
  return (
    <span className="flex h-1.5 justify-center gap-0.5" aria-hidden>
      {marks.map((mark) => (
        <span key={mark} className={cn("size-1.5 rounded-full", MARK_DOT[mark])} />
      ))}
    </span>
  );
}

function MarkBadge({ item }: { item: Item }) {
  return <span className={cn("inline-flex h-6 max-w-36 shrink-0 items-center rounded-full px-2.5 text-xs font-medium", MARK_BADGE[item.mark])}><span className="truncate">{item.badge}</span></span>;
}

function ItemTitle({ item }: { item: Item }) {
  return (
    <span className={cn(item.done && "text-fg-muted line-through")}>
      {item.title}
      {item.repeats && <Repeat className="ml-1.5 inline size-3.5 align-[-2px] text-fg-muted" aria-label="Se répète" />}
    </span>
  );
}

function ItemCard({ item, pending }: { item: Item; pending: boolean }) {
  return (
    <Card
      onClick={item.onOpen}
      footer={
        item.action && (
          <Button variant="outline" size="touch" className="w-full justify-center" disabled={pending} onClick={item.action.run} leftIcon={<Check className="size-4" aria-hidden />}>
            {item.action.label}
          </Button>
        )
      }
    >
      <span className="flex items-center justify-between gap-2">
        <span className="whitespace-nowrap text-2xl font-semibold leading-none tabular-nums tracking-tight">{item.when}</span>
        <MarkBadge item={item} />
      </span>
      <span className="mt-2 block font-medium">
        <ItemTitle item={item} />
      </span>
      {item.detail && <span className="mt-0.5 line-clamp-2 text-sm text-fg-muted">{item.detail}</span>}
      {item.people && item.people.length > 0 && <AvatarStack people={item.people} label="Personnes concernées" className="mt-2" />}
    </Card>
  );
}

/** A reminder and what can be done with it: tick it, change one's own, delete it. */
function ReminderDetails({
  reminder: r,
  me,
  pending,
  event,
  onClose,
  onToggle,
  onEdit,
  onDelete,
  onOpenEvent,
}: {
  reminder: Reminder;
  me: number | null;
  pending: boolean;
  /** The event it is about (« Me le rappeler »), when shown this period. */
  event?: CalendarEvent;
  onClose: () => void;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
  onOpenEvent: (event: CalendarEvent) => void;
}) {
  const done = Boolean(r.done_at);
  const forMe = r.staff_id === me;
  const mine = r.created_by_staff_id === me;
  const about = [
    forMe && !mine && `De la part de ${r.by_name ?? "un ancien collaborateur"}`,
    // left for a colleague: they tick it, the author sees whether they did
    !forMe && `Pour ${r.for_name ?? "un ancien collaborateur"}, ${done ? "c’est fait" : "pas encore fait"}`,
    r.notified_at && !done && "Rappel envoyé",
  ].filter(Boolean);
  return (
    <ResponsiveSheet open onOpenChange={(o) => !o && onClose()} title={r.title} description={`${formatDay(reminderDay(r))} à ${formatTime(r.remind_at)}`}>
      <div className="flex flex-col gap-4">
        {about.length > 0 && <p className="text-sm text-fg-muted">{about.join(" · ")}</p>}
        {r.note && <p className="whitespace-pre-wrap text-sm">{r.note}</p>}
        <div className="flex flex-col gap-2">
          {forMe && (
            <Button variant={done ? "outline" : "success"} size="lg" className="w-full justify-center" disabled={pending} onClick={onToggle} leftIcon={done ? undefined : <Check className="size-4" aria-hidden />}>
              {done ? "Marquer comme à faire" : "Marquer comme fait"}
            </Button>
          )}
          {event && (
            <Button variant="outline" size="lg" className="w-full justify-center" onClick={() => onOpenEvent(event)} leftIcon={<CalendarDays className="size-4" aria-hidden />}>
              Voir l’événement
            </Button>
          )}
          {mine && (
            <Button variant="outline" size="lg" className="w-full justify-center" disabled={pending} onClick={onEdit} leftIcon={<Pencil className="size-4" aria-hidden />}>
              Modifier
            </Button>
          )}
          <Button variant="ghost" size="lg" className="w-full justify-center" disabled={pending} onClick={onDelete} leftIcon={<Trash2 className="size-4 text-danger" aria-hidden />}>
            Supprimer
          </Button>
        </div>
      </div>
    </ResponsiveSheet>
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
    <div ref={grid}>
      <div className="grid grid-cols-7 border-b border-border">
        {WEEKDAY_SHORT.map((d, i) => (
          <p key={d} className="py-2 text-center text-xs font-medium text-fg-muted" title={WEEKDAY_NAMES[i]}>
            {d.slice(0, 1)}
            <span className="hidden @xl:inline">{d.slice(1)}</span>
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
            ...events.map((e) => ({ key: `e${occurrenceKey(e)}`, text: e.title, mark: e.layer as Mark })),
            ...open.map((r) => ({ key: `r${r.id}`, text: r.title, mark: "mine" as Mark })),
          ];
          const outside = !day.startsWith(month);
          return (
            <button
              key={day}
              type="button"
              onClick={() => (narrow() ? onSelect(day) : onPick(day))}
              aria-label={`${formatDay(day)}${work ? ` : ${workShort(work)}` : ""}${events.length ? ` : ${events.length} événement${events.length > 1 ? "s" : ""}` : ""}${open.length ? ` : ${open.length} rappel${open.length > 1 ? "s" : ""}` : ""}`}
              aria-current={day === picked ? "date" : undefined}
              className={cn(
                "focus-ring flex min-h-14 min-w-0 flex-col items-center gap-1 border-b border-border p-1 text-left transition-colors hover:bg-surface-hover @xl:min-h-24 @xl:items-stretch @xl:border-r @xl:p-1.5 [&:nth-child(7n)]:border-r-0",
                outside && "opacity-45",
                day === picked && "@max-xl:bg-brand-subtle"
              )}
            >
              <span className="flex items-center justify-between gap-1">
                <span className={cn("grid size-7 place-items-center rounded-full text-sm font-semibold tabular-nums", day === today ? "bg-brand text-brand-foreground" : "text-fg")}>{Number(day.slice(8))}</span>
                {work && (
                  <span className={cn("hidden min-w-0 truncate text-[0.6875rem] tabular-nums @xl:block", work.absence ? "text-warning" : "text-fg-muted")} aria-hidden>
                    {workShort(work)}
                  </span>
                )}
              </span>
              <span className="@xl:hidden">
                <Dots marks={[...new Set(lines.map((l) => l.mark))]} />
              </span>
              {lines.slice(0, 2).map((line) => (
                <span key={line.key} className="hidden min-w-0 items-center gap-1.5 px-1 text-xs @xl:flex" aria-hidden>
                  <span className={cn("size-1.5 shrink-0 rounded-full", MARK_DOT[line.mark])} />
                  <span className="truncate">{line.text}</span>
                </span>
              ))}
              {lines.length > 2 && (
                <span className="hidden px-1 text-xs text-fg-muted @xl:block" aria-hidden>
                  + {plural(lines.length - 2, "autre")}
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
      title={reminder ? "Modifier le rappel" : aboutEvent ? "Me le rappeler" : "Nouveau rappel"}
      description={
        forStaffId
          ? "Le rappel apparaît aussi dans son agenda ; la personne est prévenue maintenant, puis à l’heure choisie."
          : tiedToEvent
            ? "Un rappel pour vous seul, lié à cet événement : une notification à l’heure choisie."
            : "Vous recevez une notification à l’heure choisie."
      }
      footer={
        <SheetActions onCancel={onClose}>
          <Button type="submit" form={`${id}-form`} variant="primary" isLoading={pending} loadingText="Enregistrement" disabled={!title.trim() || !at} className="justify-center">
            {reminder ? "Enregistrer" : forStaffId ? "Laisser le rappel" : "Ajouter le rappel"}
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
