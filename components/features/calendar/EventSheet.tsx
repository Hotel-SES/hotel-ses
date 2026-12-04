"use client";

import { useId, useMemo, useState } from "react";
import { Bell, Building2, CalendarDays, Check, Trash2, Users } from "lucide-react";
import { ResponsiveSheet, SheetActions } from "@/components/app/ResponsiveSheet";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { DateTimeField } from "@/components/features/DateTimeField";
import { Field, Segmented, Select, TextArea, TextInput } from "@/components/features/Forms";
import { useServices } from "@/components/app/HotelLists";
import { formatDay } from "@/lib/calendar";
import {
  ALERT_DAYS,
  ALERT_LABEL,
  EVENT_NOTE_MAX,
  EVENT_TITLE_MAX,
  alertAt,
  canWriteLayer,
  eventFormValues,
  type AlertDays,
  type CalendarEvent,
  type EventInput,
  type EventLayer,
  type EventRights,
} from "@/lib/events";
import { formatTime, toHotelDateTimeValue } from "@/lib/datetime";
import { cn } from "@/lib/utils";

const LAYER_OPTIONS: { value: EventLayer; label: string }[] = [
  { value: "hotel", label: "Tout l’hôtel" },
  { value: "service", label: "Un service" },
];

/** "Le 12/12/2026 de 10:00 à 12:00", "Du 12/12/2026 au 14/12/2026": when an event takes place. */
export function eventWhen(event: Pick<CalendarEvent, "starts_at" | "ends_at" | "all_day">): string {
  const { start, end } = eventFormValues(event);
  const [startDay, endDay] = [start.slice(0, 10), end.slice(0, 10)];
  if (event.all_day) return startDay === endDay ? `Le ${formatDay(startDay)}, toute la journée` : `Du ${formatDay(startDay)} au ${formatDay(endDay)}`;
  return startDay === endDay
    ? `Le ${formatDay(startDay)} de ${formatTime(event.starts_at)} à ${formatTime(event.ends_at)}`
    : `Du ${formatDay(startDay)} à ${formatTime(event.starts_at)} au ${formatDay(endDay)} à ${formatTime(event.ends_at)}`;
}

/** A new event: 9:00–10:00 on that day; today, from the next round hour if 9:00 has passed. */
function newEventTimes(day: string): { start: string; end: string } {
  const now = toHotelDateTimeValue(Date.now());
  const hour = now.slice(0, 10) === day && now.slice(11) >= "09:00" ? Math.min(Number(now.slice(11, 13)) + 1, 22) : 9;
  const at = (h: number) => `${day}T${String(h).padStart(2, "0")}:00`;
  return { start: at(hour), end: at(hour + 1) };
}

/**
 * An event of the calendar: a new one, one to change (whoever may write its layer), or
 * one to read (everyone else who sees it).
 */
export function EventSheet({
  event,
  day,
  rights,
  people,
  me,
  pending,
  onClose,
  onSave,
  onDelete,
}: {
  event: CalendarEvent | null;
  /** The day a new event starts on. */
  day: string;
  rights: EventRights;
  /** Colleagues who may be concerned by it. */
  people: { id: number; full_name: string }[];
  me: number | null;
  pending: boolean;
  onClose: () => void;
  onSave: (input: EventInput) => void;
  onDelete: () => void;
}) {
  const services = useServices();
  const editable = !event || canWriteLayer(rights, event.layer, event.department);
  if (!editable && event) return <EventDetails event={event} serviceName={services.name} onClose={onClose} />;

  return <EventForm event={event} day={day} rights={rights} people={people} me={me} pending={pending} onClose={onClose} onSave={onSave} onDelete={onDelete} />;
}

function EventForm({
  event,
  day,
  rights,
  people,
  me,
  pending,
  onClose,
  onSave,
  onDelete,
}: {
  event: CalendarEvent | null;
  day: string;
  rights: EventRights;
  people: { id: number; full_name: string }[];
  me: number | null;
  pending: boolean;
  onClose: () => void;
  onSave: (input: EventInput) => void;
  onDelete: () => void;
}) {
  const id = useId();
  const services = useServices();
  const serviceOptions = useMemo(
    () => services.staffOptions(event?.department ?? undefined).filter((o) => rights.services === "all" || rights.services.includes(o.value)),
    [services, rights.services, event?.department]
  );
  const layerOptions = LAYER_OPTIONS.filter((o) => (o.value === "hotel" ? rights.hotel : serviceOptions.length > 0));
  const initial = event ? eventFormValues(event) : newEventTimes(day);

  const [title, setTitle] = useState(event?.title ?? "");
  const [note, setNote] = useState(event?.note ?? "");
  const [layer, setLayer] = useState<EventLayer>(event?.layer ?? layerOptions[0]?.value ?? "hotel");
  const [department, setDepartment] = useState(event?.department ?? serviceOptions[0]?.value ?? "");
  const [allDay, setAllDay] = useState(event?.all_day ?? false);
  const [start, setStart] = useState(initial.start);
  const [end, setEnd] = useState(initial.end);
  const [chosen, setChosen] = useState<number[]>(event?.people.map((p) => p.id) ?? []);
  const [alerts, setAlerts] = useState<AlertDays[]>(event?.alerts ?? [1]);
  const [search, setSearch] = useState("");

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

  const now = Date.now();
  const passed = (days: AlertDays) => Boolean(start) && alertAt({ allDay, start }, days) <= now;
  const toggleAlert = (days: AlertDays) => setAlerts((prev) => (prev.includes(days) ? prev.filter((d) => d !== days) : [...prev, days]));
  const togglePerson = (personId: number) => setChosen((prev) => (prev.includes(personId) ? prev.filter((x) => x !== personId) : [...prev, personId]));
  const shown = useMemo(() => {
    const q = search.trim().toLowerCase();
    // the people chosen first, then everyone else who matches
    return [...people].filter((p) => !q || p.full_name.toLowerCase().includes(q)).sort((a, b) => Number(chosen.includes(b.id)) - Number(chosen.includes(a.id)));
    // the order is fixed when the sheet opens or the search changes, not on each tick
  }, [people, search]);

  const valid = title.trim() && start && end && (allDay ? end >= start : end > start) && (layer === "hotel" || department);

  return (
    <ResponsiveSheet
      open
      onOpenChange={(o) => !o && onClose()}
      title={event ? "Modifier l’événement" : "Nouvel événement"}
      description="Visible dans le calendrier de tout l’hôtel, ou d’un service. Les personnes concernées sont prévenues maintenant, puis aux rappels choisis."
      footer={
        <SheetActions
          onCancel={onClose}
          secondary={
            event ? (
              <Button type="button" variant="ghost" onClick={onDelete} disabled={pending} leftIcon={<Trash2 className="size-4" aria-hidden />} className="text-danger hover:bg-danger-subtle">
                Supprimer
              </Button>
            ) : undefined
          }
        >
          <Button type="submit" form={`${id}-form`} variant="primary" isLoading={pending} loadingText="Enregistrement" disabled={!valid} className="justify-center">
            {event ? "Enregistrer" : "Ajouter l’événement"}
          </Button>
        </SheetActions>
      }
    >
      <form
        id={`${id}-form`}
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) onSave({ layer, department: layer === "service" ? department : null, title, note, allDay, start, end, people: chosen, alerts: alerts.filter((d) => !passed(d) || event?.alerts.includes(d)) });
        }}
      >
        <Field label="Titre" htmlFor={`${id}-title`}>
          <TextInput id={`${id}-title`} required autoFocus maxLength={EVENT_TITLE_MAX} placeholder="ex. Arrivée du groupe Lufthansa" value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>

        {layerOptions.length > 1 && <Segmented label="Pour" value={layer} onChange={setLayer} options={layerOptions} />}
        {layer === "service" && (
          <Field label="Service" htmlFor={`${id}-service`}>
            <Select id={`${id}-service`} value={department} options={serviceOptions} onChange={setDepartment} />
          </Field>
        )}

        <label htmlFor={`${id}-allday`} className="flex items-center justify-between gap-3 rounded-lg border border-border px-3 py-2.5">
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
          </div>
        )}

        <Field label="Note" htmlFor={`${id}-note`} hint="Facultatif">
          <TextArea id={`${id}-note`} maxLength={EVENT_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-1.5 text-sm font-medium text-fg-secondary">Prévenir les personnes concernées</legend>
          <div className="grid grid-cols-2 gap-2">
            {ALERT_DAYS.map((days) => {
              const on = alerts.includes(days);
              const gone = passed(days) && !event?.alerts.includes(days);
              return (
                <label key={days} className={cn("flex items-center gap-2.5 rounded-lg border border-border px-3 py-2.5 text-sm", gone ? "text-fg-muted" : "cursor-pointer text-fg")}>
                  <input type="checkbox" checked={on && !gone} disabled={gone} onChange={() => toggleAlert(days)} className="focus-ring size-5 shrink-0 rounded border-border-strong accent-brand" />
                  {ALERT_LABEL[days]}
                </label>
              );
            })}
          </div>
          <p className="text-xs text-fg-muted">À 8 h, le jour dit. Si personne n’est choisi, c’est vous qui êtes prévenu(e).</p>
        </fieldset>

        <fieldset className="flex min-w-0 flex-col gap-2">
          <legend className="mb-1.5 text-sm font-medium text-fg-secondary">
            Personnes concernées {chosen.length > 0 && <span className="tabular-nums text-fg-muted">({chosen.length})</span>}
          </legend>
          <TextInput aria-label="Chercher une personne" placeholder="Chercher une personne" value={search} onChange={(e) => setSearch(e.target.value)} className="h-10" />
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
                    <span className={cn("grid size-5 shrink-0 place-items-center rounded-full border-2", on ? "border-brand bg-brand text-brand-foreground" : "border-border-strong")} aria-hidden>
                      {on && <Check className="size-3" strokeWidth={3} />}
                    </span>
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

/** An event the person sees but may not change. */
function EventDetails({ event, serviceName, onClose }: { event: CalendarEvent; serviceName: (code: string) => string; onClose: () => void }) {
  return (
    <ResponsiveSheet open onOpenChange={(o) => !o && onClose()} title={event.title} description={eventWhen(event)}>
      <dl className="flex flex-col gap-3 text-sm">
        <Detail icon={<Building2 className="size-4" aria-hidden />} label="Pour">
          {event.layer === "service" && event.department ? serviceName(event.department) : "Tout l’hôtel"}
        </Detail>
        {event.note && (
          <Detail icon={<CalendarDays className="size-4" aria-hidden />} label="Note">
            <span className="whitespace-pre-wrap">{event.note}</span>
          </Detail>
        )}
        {event.people.length > 0 && (
          <Detail icon={<Users className="size-4" aria-hidden />} label="Personnes concernées">
            {event.people.map((p) => p.full_name).join(", ")}
          </Detail>
        )}
        {event.alerts.length > 0 && (
          <Detail icon={<Bell className="size-4" aria-hidden />} label="Rappels">
            {event.alerts.map((d) => ALERT_LABEL[d].toLowerCase()).join(", ")}
          </Detail>
        )}
        {event.by_name && <p className="text-xs text-fg-muted">Ajouté par {event.by_name}</p>}
      </dl>
    </ResponsiveSheet>
  );
}

function Detail({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <span className="mt-0.5 text-fg-muted">{icon}</span>
      <div className="min-w-0">
        <dt className="text-xs font-medium text-fg-muted">{label}</dt>
        <dd className="text-fg">{children}</dd>
      </div>
    </div>
  );
}
