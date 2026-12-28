"use client";

import { HotelTimeNote } from "@/components/app/HotelTimeNote";
import { useId, useMemo, useState } from "react";
import { Bell, BellPlus, Building2, CalendarDays, Megaphone, Plus, Repeat, Trash2, Users, X } from "lucide-react";
import { ResponsiveSheet, SheetActions } from "@/components/app/ResponsiveSheet";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { DateTimeField } from "@/components/features/DateTimeField";
import { Detail, RappelsField, RepeatFields, repeatState, toRecurrence, type RepeatState } from "./EventFields";
import { PlannedMeetingSheet } from "@/components/features/meetings/PlanMeetingSheet";
import { Field, SearchField, Segmented, Select, TextArea, TextInput } from "@/components/features/Forms";
import { ToggleChip } from "@/components/ui/toggle-chip";
import { CheckCircle } from "@/components/ui/check-circle";
import { matchesWords } from "@/lib/search";
import { useServices } from "@/components/app/HotelLists";
import { WEEKDAY_NAMES, WEEKDAY_SHORT, formatDay, weekdayOf } from "@/lib/calendar";
import {
  EVENT_NOTE_MAX,
  EVENT_RAPPELS_MAX,
  EVENT_STATUSES,
  EVENT_STATUS_LABEL,
  EVENT_TITLE_MAX,
  RAPPEL_MAX_MINUTES,
  canEdit,
  cleanRecurrence,
  creatableLayers,
  eventFormValues,
  eventInstants,
  rappelAt,
  rappelLabel,
  rappelUnits,
  recurrenceLabel,
  type CalendarEvent,
  type EventInput,
  type EventLayer,
  type EventRights,
  type EventScope,
  type EventStatus,
  type Recurrence,
  type RappelUnit,
  type RecurrenceFreq,
} from "@/lib/events";
import type { ChannelItem } from "@/lib/lists";
import { formatTime, toHotelDateTimeValue } from "@/lib/datetime";
import { cn } from "@/lib/utils";

const LAYER_TEXT: Record<EventLayer, string> = { hotel: "Tout l’hôtel", service: "Un service", marketing: "Marketing" };

/** "Le 12/12/2026 de 10:00 à 12:00", "Du 12/12/2026 au 14/12/2026": when an occurrence takes place. */
export function eventWhen(event: Pick<CalendarEvent, "starts_at" | "ends_at" | "all_day">): string {
  const { start, end } = eventFormValues(event);
  const [startDay, endDay] = [start.slice(0, 10), end.slice(0, 10)];
  if (event.all_day) return startDay === endDay ? `Le ${formatDay(startDay)}, toute la journée` : `Du ${formatDay(startDay)} au ${formatDay(endDay)}`;
  return startDay === endDay
    ? `Le ${formatDay(startDay)} de ${formatTime(event.starts_at)} à ${formatTime(event.ends_at)}`
    : `Du ${formatDay(startDay)} à ${formatTime(event.starts_at)} au ${formatDay(endDay)} à ${formatTime(event.ends_at)}`;
}

/** How a series repeats, said from its first day. */
export const seriesLabel = (event: Pick<CalendarEvent, "recurrence" | "event_starts_at">) =>
  event.recurrence ? recurrenceLabel(event.recurrence, toHotelDateTimeValue(event.event_starts_at).slice(0, 10)) : null;

/** A new event: 9:00–10:00 on that day; today, from the next round hour if 9:00 has passed. */
function newEventTimes(day: string): { start: string; end: string } {
  const now = toHotelDateTimeValue(Date.now());
  const hour = now.slice(0, 10) === day && now.slice(11) >= "09:00" ? Math.min(Number(now.slice(11, 13)) + 1, 22) : 9;
  const at = (h: number) => `${day}T${String(h).padStart(2, "0")}:00`;
  return { start: at(hour), end: at(hour + 1) };
}

/**
 * The form's times moved onto the series: the change made on this occurrence (« one
 * hour later », « the next day ») applied to the series' first occurrence.
 */
function onSeries(event: CalendarEvent, input: Pick<EventInput, "allDay" | "start" | "end">): { start: string; end: string } {
  const { starts_at, ends_at } = eventInstants(input);
  const shift = new Date(starts_at).getTime() - new Date(event.starts_at).getTime();
  const length = new Date(ends_at).getTime() - new Date(starts_at).getTime();
  const first = new Date(event.event_starts_at).getTime() + shift;
  return eventFormValues({ starts_at: new Date(first).toISOString(), ends_at: new Date(first + length).toISOString(), all_day: input.allDay });
}

export interface EventSheetProps {
  /** The occurrence opened; null: a new event. */
  event: CalendarEvent | null;
  /** The day a new event starts on. */
  day: string;
  rights: EventRights;
  /** Colleagues who may be concerned by it. */
  people: { id: number; full_name: string }[];
  /** Channels of marketing events (archived ones included: an event may still name one). */
  channels: ChannelItem[];
  me: number | null;
  /** On the editorial calendar: always a marketing event, called a publication. */
  publication?: boolean;
  pending: boolean;
  onClose: () => void;
  onSave: (input: EventInput, scope: EventScope) => void;
  onDelete: (scope: EventScope) => void;
  /** « Me le rappeler »: a personal reminder about this occurrence. */
  onRemindMe: (event: CalendarEvent) => void;
}

/**
 * An event of the calendar: a new one, one to change (direction, or the chef who
 * created it), or one to read (everyone else who sees it), who may still ask for a
 * reminder about it.
 */
export function EventSheet(props: EventSheetProps) {
  const services = useServices();
  const { event } = props;
  // a planned meeting belongs to its conversation: joined, changed or cancelled from there
  if (event && !isShared(event)) return <PlannedMeetingSheet event={event} me={props.me} onClose={props.onClose} />;
  if (event && !canEdit(props.rights, event)) {
    return <EventDetails event={event} serviceName={services.name} channelName={channelName(props.channels)} onClose={props.onClose} onRemindMe={() => props.onRemindMe(event)} />;
  }
  return <EventForm {...props} event={event} />;
}

/** An event of the calendar's own layers (not a planned meeting). */
type SharedEvent = CalendarEvent & { layer: EventLayer };
const isShared = (event: CalendarEvent): event is SharedEvent => event.layer !== "meeting";

export const channelName = (channels: readonly ChannelItem[]) => (code: string) => channels.find((c) => c.code === code)?.label ?? code;

function EventForm({ event, day, rights, people, channels, me, publication = false, pending, onClose, onSave, onDelete, onRemindMe }: EventSheetProps & { event: SharedEvent | null }) {
  const id = useId();
  const services = useServices();
  const serviceOptions = useMemo(
    () => services.staffOptions(event?.department ?? undefined).filter((o) => rights.manage || o.value === rights.chefOf || o.value === event?.department),
    [services, rights.manage, rights.chefOf, event?.department]
  );
  const layers = creatableLayers(rights);
  const layerOptions = (event && !layers.includes(event.layer) ? [...layers, event.layer] : layers).map((value) => ({ value, label: LAYER_TEXT[value] }));
  const initial = event ? eventFormValues(event) : newEventTimes(day);
  const series = Boolean(event?.recurrence);
  // a changed occurrence of a series does not repeat on its own
  const detached = Boolean(event?.series_id);

  const [title, setTitle] = useState(event?.title ?? "");
  const [note, setNote] = useState(event?.note ?? "");
  const [layer, setLayer] = useState<EventLayer>(event?.layer ?? (publication ? "marketing" : undefined) ?? layerOptions[0]?.value ?? "service");
  const [department, setDepartment] = useState(event?.department ?? serviceOptions[0]?.value ?? "");
  const [allDay, setAllDay] = useState(event?.all_day ?? false);
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);
  const [chosen, setChosen] = useState<number[]>(event?.people.map((p) => p.id) ?? []);
  const [chosenServices, setChosenServices] = useState<string[]>(event?.departments ?? []);
  const [rappels, setRappels] = useState<number[]>(event?.rappels ?? [1440]);
  const [status, setStatus] = useState<EventStatus>(event?.status ?? "idea");
  const [channel, setChannel] = useState(event?.channel ?? "");
  const [search, setSearch] = useState("");
  const [repeat, setRepeat] = useState<RepeatState>(() => repeatState(event?.recurrence ?? null, initial.start.slice(0, 10)));
  // on a series: the choice « cet événement » or « toute la série », for saving or deleting
  const [asking, setAsking] = useState<"save" | "delete" | null>(null);

  const switchAllDay = (on: boolean) => {
    setAllDay(on);
    setStart((s) => (on ? s.slice(0, 10) : `${s.slice(0, 10)}T09:00`));
    setEnd((e) => (on ? e.slice(0, 10) : `${e.slice(0, 10)}T10:00`));
  };
  // a new start moves the end with it when the end would come first
  const changeStart = (value: string) => {
    setStart(value);
    if (value && end <= value) setEnd(allDay ? value : `${value.slice(0, 11)}${String(Math.min(Number(value.slice(11, 13)) + 1, 23)).padStart(2, "0")}${value.slice(13)}`);
  };
  // open services, plus any archived one the event still lists (so it can be removed)
  const concernedOptions = useMemo(() => {
    const open = services.staffOptions();
    const kept = (event?.departments ?? []).filter((code) => !open.some((o) => o.value === code)).map((code) => ({ value: code, label: services.name(code) }));
    return [...open, ...kept];
  }, [services, event?.departments]);
  const toggleService = (code: string) => setChosenServices((prev) => (prev.includes(code) ? prev.filter((x) => x !== code) : [...prev, code]));
  const togglePerson = (personId: number) => setChosen((prev) => (prev.includes(personId) ? prev.filter((x) => x !== personId) : [...prev, personId]));
  const shown = useMemo(() => {
    const q = search.trim();
    // the people chosen first, then everyone else who matches
    return [...people].filter((p) => !q || matchesWords(p.full_name, q)).sort((a, b) => Number(chosen.includes(b.id)) - Number(chosen.includes(a.id)));
    // the order is fixed when the sheet opens or the search changes, not on each tick
  }, [people, search]);

  const recurrence = detached ? null : toRecurrence(repeat);
  const repeatChanged = series && JSON.stringify(cleanRecurrence(event?.recurrence ?? null)) !== JSON.stringify(recurrence);
  const valid =
    title.trim() &&
    start &&
    end &&
    (allDay ? end >= start : end > start) &&
    (layer !== "service" || department) &&
    (repeat.freq !== "week" || repeat.weekdays.length > 0) &&
    (repeat.end !== "until" || (repeat.until && repeat.until >= start.slice(0, 10))) &&
    (repeat.end !== "count" || Number(repeat.count) >= 1);

  const input = (): EventInput => ({
    layer,
    department: layer === "service" ? department : null,
    title,
    note,
    allDay,
    start,
    end,
    recurrence,
    people: chosen,
    departments: chosenServices,
    rappels,
    status: layer === "marketing" ? status : null,
    channel: layer === "marketing" ? channel || null : null,
  });
  const send = (scope: EventScope) => {
    const values = input();
    // the whole series: the change made on this occurrence applies to the first one
    onSave(scope === "series" && event && series ? { ...values, ...onSeries(event, values) } : values, scope);
  };
  const channelOptions = useMemo(
    () => [{ value: "", label: "Aucun" }, ...channels.filter((c) => !c.archived_at || c.code === event?.channel).map((c) => ({ value: c.code, label: c.label }))],
    [channels, event?.channel]
  );

  return (
    <ResponsiveSheet
      open
      onOpenChange={(o) => !o && onClose()}
      title={publication ? (event ? "Modifier la publication" : "Nouvelle publication") : event ? "Modifier l’événement" : "Nouvel événement"}
      description={
        series ? (seriesLabel(event!) ?? undefined) : detached ? "Une occurrence modifiée d’un événement qui se répète." : "Les personnes et services concernés sont prévenus maintenant, puis à chaque rappel."
      }
      footer={
        asking ? (
          <div className="flex w-full flex-col gap-2">
            <p className="text-sm text-fg-secondary">{asking === "save" ? "Appliquer la modification à :" : "Supprimer :"}</p>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              <Button type="button" variant="ghost" onClick={() => setAsking(null)} disabled={pending}>
                Retour
              </Button>
              <Button
                type="button"
                variant={asking === "delete" ? "destructive" : "secondary"}
                isLoading={pending}
                onClick={() => (asking === "save" ? send("one") : onDelete("one"))}
                className="justify-center"
              >
                Cet événement
              </Button>
              <Button
                type="button"
                variant={asking === "delete" ? "destructive" : "primary"}
                isLoading={pending}
                onClick={() => (asking === "save" ? send("series") : onDelete("series"))}
                className="justify-center"
              >
                Toute la série
              </Button>
            </div>
          </div>
        ) : (
          <SheetActions
            onCancel={onClose}
            secondary={
              event ? (
                <Button
                  type="button"
                  variant="ghost"
                  onClick={() => (series ? setAsking("delete") : onDelete("series"))}
                  disabled={pending}
                  leftIcon={<Trash2 className="size-4" aria-hidden />}
                  className="text-danger hover:bg-danger-subtle"
                >
                  Supprimer
                </Button>
              ) : undefined
            }
          >
            <Button type="submit" form={`${id}-form`} variant="primary" isLoading={pending} loadingText="Enregistrement" disabled={!valid} className="justify-center">
              {event ? "Enregistrer" : publication ? "Ajouter la publication" : "Ajouter l’événement"}
            </Button>
          </SheetActions>
        )
      }
    >
      <form
        id={`${id}-form`}
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!valid) return;
          // a series whose repetition changes is changed as a whole; else ask
          if (series && !repeatChanged) setAsking("save");
          else send("series");
        }}
      >
        {event && (
          // a reminder for oneself about this occurrence (the rappels below go to the people concerned)
          <Button type="button" variant="outline" size="touch" onClick={() => onRemindMe(event)} disabled={pending} leftIcon={<BellPlus className="size-4" aria-hidden />} className="self-start">
            Me le rappeler
          </Button>
        )}
        <Field label="Titre" htmlFor={`${id}-title`}>
          <TextInput id={`${id}-title`} required autoFocus maxLength={EVENT_TITLE_MAX} placeholder={publication ? "ex. Vidéo du spa" : "ex. Arrivée du groupe Lufthansa"} value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>

        {!publication && layerOptions.length > 1 && <Segmented label="Pour" value={layer} onChange={setLayer} options={layerOptions} />}
        {layer === "service" && (
          <Field label="Service" htmlFor={`${id}-service`}>
            <Select id={`${id}-service`} value={department} options={serviceOptions} onChange={setDepartment} />
          </Field>
        )}
        {layer === "marketing" && (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Statut" htmlFor={`${id}-status`}>
              <Select id={`${id}-status`} value={status} options={EVENT_STATUSES.map((s) => ({ value: s, label: EVENT_STATUS_LABEL[s] }))} onChange={setStatus} />
            </Field>
            <Field label="Canal" htmlFor={`${id}-channel`}>
              <Select id={`${id}-channel`} value={channel} options={channelOptions} onChange={setChannel} />
            </Field>
          </div>
        )}

        <label htmlFor={`${id}-allday`} className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2">
          <span className="text-sm font-medium text-fg">Toute la journée</span>
          <Switch id={`${id}-allday`} checked={allDay} onCheckedChange={switchAllDay} />
        </label>
        {allDay ? (
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Premier jour" htmlFor={`${id}-from`}>
              <TextInput id={`${id}-from`} type="date" required value={start} onChange={(e) => changeStart(e.target.value)} />
            </Field>
            <Field label="Dernier jour" htmlFor={`${id}-to`}>
              <TextInput id={`${id}-to`} type="date" required min={start} value={end} onChange={(e) => setEnd(e.target.value)} />
            </Field>
          </div>
        ) : (
          // one under the other: side by side, the sheet is too narrow to show the time
          <div className="flex flex-col gap-4">
            <DateTimeField id={`${id}-start`} label="Début" value={start} onChange={changeStart} required />
            <DateTimeField id={`${id}-end`} label="Fin" value={end} onChange={setEnd} required />
            <HotelTimeNote className="-mt-2" />
          </div>
        )}

        {!detached && <RepeatFields id={id} value={repeat} firstDay={start.slice(0, 10)} onChange={setRepeat} />}

        <Field label="Note" htmlFor={`${id}-note`} hint="Facultatif">
          <TextArea id={`${id}-note`} maxLength={EVENT_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>

        <RappelsField id={id} value={rappels} allDay={allDay} start={start} repeats={Boolean(recurrence)} onChange={setRappels} />

        <fieldset className="flex min-w-0 flex-col gap-2">
          <legend className="mb-2 text-sm font-medium text-fg-secondary">
            Services concernés {chosenServices.length > 0 && <span className="tabular-nums text-fg-muted">({chosenServices.length})</span>}
          </legend>
          <p className="-mt-1 text-xs text-fg-muted">Tout le service voit l’événement, sans pouvoir le modifier, et reçoit ses rappels.</p>
          <div className="flex flex-wrap gap-2">
            {concernedOptions.map((s) => {
              return <ToggleChip key={s.value} pressed={chosenServices.includes(s.value)} onClick={() => toggleService(s.value)} label={s.label} />;
            })}
          </div>
        </fieldset>

        <fieldset className="flex min-w-0 flex-col gap-2">
          <legend className="mb-2 text-sm font-medium text-fg-secondary">
            Personnes concernées {chosen.length > 0 && <span className="tabular-nums text-fg-muted">({chosen.length})</span>}
          </legend>
          <SearchField label="Chercher une personne" placeholder="Chercher une personne" value={search} onChange={setSearch} inputClassName="h-10" />
          <div className="max-h-56 overflow-y-auto rounded-lg border border-border">
            {shown.length ? (
              shown.map((p) => {
                const on = chosen.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    onClick={() => togglePerson(p.id)}
                    className="focus-ring flex min-h-11 w-full items-center gap-3 border-b border-border-subtle px-3 text-left text-sm last:border-b-0 hover:bg-surface-hover"
                  >
                    <CheckCircle checked={on} />
                    <span className="min-w-0 flex-1 truncate">{p.full_name}</span>
                    {p.id === me && <span className="text-xs text-fg-muted">vous</span>}
                  </button>
                );
              })
            ) : (
              <p className="px-3 py-3 text-sm text-fg-muted">Personne ne correspond.</p>
            )}
          </div>
        </fieldset>
      </form>
    </ResponsiveSheet>
  );
}

/* ───────────── read only ───────────── */

/** An event the person sees but may not change: they may still ask to be reminded. */
function EventDetails({
  event,
  serviceName,
  channelName,
  onClose,
  onRemindMe,
}: {
  event: CalendarEvent;
  serviceName: (code: string) => string;
  channelName: (code: string) => string;
  onClose: () => void;
  onRemindMe: () => void;
}) {
  const repeats = seriesLabel(event);
  return (
    <ResponsiveSheet
      open
      onOpenChange={(o) => !o && onClose()}
      title={event.title}
      description={eventWhen(event)}
      footer={
        <SheetActions onCancel={onClose}>
          <Button type="button" variant="primary" onClick={onRemindMe} leftIcon={<BellPlus className="size-4" aria-hidden />} className="justify-center">
            Me le rappeler
          </Button>
        </SheetActions>
      }
    >
      <dl className="flex flex-col gap-3 text-sm">
        <Detail icon={<Building2 className="size-4" aria-hidden />} label="Pour">
          {event.layer === "service" && event.department ? serviceName(event.department) : event.layer === "marketing" ? "Marketing" : "Tout l’hôtel"}
        </Detail>
        {repeats && (
          <Detail icon={<Repeat className="size-4" aria-hidden />} label="Se répète">
            {repeats}
          </Detail>
        )}
        {event.layer === "marketing" && (event.status || event.channel) && (
          <Detail icon={<Megaphone className="size-4" aria-hidden />} label="Marketing">
            {[event.status ? EVENT_STATUS_LABEL[event.status] : null, event.channel ? channelName(event.channel) : null].filter(Boolean).join(" · ")}
          </Detail>
        )}
        {event.note && (
          <Detail icon={<CalendarDays className="size-4" aria-hidden />} label="Note">
            <span className="max-w-prose whitespace-pre-wrap break-words leading-relaxed">{event.note}</span>
          </Detail>
        )}
        {event.departments.length > 0 && (
          <Detail icon={<Building2 className="size-4" aria-hidden />} label="Services concernés">
            {event.departments.map(serviceName).join(", ")}
          </Detail>
        )}
        {event.people.length > 0 && (
          <Detail icon={<Users className="size-4" aria-hidden />} label="Personnes concernées">
            {event.people.map((p) => p.full_name).join(", ")}
          </Detail>
        )}
        {event.rappels.length > 0 && (
          <Detail icon={<Bell className="size-4" aria-hidden />} label="Rappels">
            {event.rappels.map((m) => rappelLabel(m, event.all_day).toLowerCase()).join(", ")}
          </Detail>
        )}
        {event.by_name && <p className="text-xs text-fg-muted">Ajouté par {event.by_name}</p>}
      </dl>
    </ResponsiveSheet>
  );
}
