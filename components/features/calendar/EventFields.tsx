"use client";

import { useState } from "react";
import { Bell, Plus, Repeat as RepeatIcon, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Segmented, Select, TextInput } from "@/components/features/Forms";
import { WEEKDAY_NAMES, WEEKDAY_SHORT, weekdayOf } from "@/lib/calendar";
import { EVENT_RAPPELS_MAX, RAPPEL_MAX_MINUTES, cleanRecurrence, eventInstants, rappelAt, rappelLabel, rappelUnits, recurrenceLabel, type Recurrence, type RappelUnit, type RecurrenceFreq } from "@/lib/events";
import { cn } from "@/lib/utils";

/* What an event's form and a planned meeting's form share: when it repeats, its rappels. */

type Repeat = "none" | RecurrenceFreq;
const REPEAT_OPTIONS: { value: Repeat; label: string }[] = [
  { value: "none", label: "Jamais" },
  { value: "day", label: "Chaque jour" },
  { value: "week", label: "Chaque semaine" },
  { value: "month", label: "Chaque mois" },
  { value: "year", label: "Chaque année" },
];
const INTERVAL_UNIT: Record<RecurrenceFreq, string> = { day: "jour(s)", week: "semaine(s)", month: "mois", year: "an(s)" };
type RepeatEnd = "never" | "until" | "count";
const END_OPTIONS: { value: RepeatEnd; label: string }[] = [
  { value: "never", label: "Sans fin" },
  { value: "until", label: "Jusqu’au" },
  { value: "count", label: "Nombre de fois" },
];

/* ───────────── repeat ───────────── */

export interface RepeatState {
  freq: Repeat;
  interval: string;
  weekdays: number[];
  end: RepeatEnd;
  until: string;
  count: string;
}

export function repeatState(r: Recurrence | null, firstDay: string): RepeatState {
  return {
    freq: r?.freq ?? "none",
    interval: String(r?.interval ?? 1),
    weekdays: r?.weekdays?.length ? r.weekdays : [weekdayOf(firstDay)],
    end: r?.until ? "until" : r?.count ? "count" : "never",
    until: r?.until ?? "",
    count: String(r?.count ?? 10),
  };
}

export function toRecurrence(s: RepeatState): Recurrence | null {
  if (s.freq === "none") return null;
  return cleanRecurrence({
    freq: s.freq,
    interval: Math.max(1, Math.min(99, Math.trunc(Number(s.interval)) || 1)),
    weekdays: s.freq === "week" ? s.weekdays : undefined,
    until: s.end === "until" ? s.until || undefined : undefined,
    count: s.end === "count" ? Math.max(1, Math.min(999, Math.trunc(Number(s.count)) || 1)) : undefined,
  });
}

export function RepeatFields({ id, value: s, firstDay, onChange }: { id: string; value: RepeatState; firstDay: string; onChange: (s: RepeatState) => void }) {
  const set = (change: Partial<RepeatState>) => onChange({ ...s, ...change });
  const recurrence = toRecurrence(s);
  return (
    <div className="flex flex-col gap-3">
      <Field label="Répéter" htmlFor={`${id}-repeat`}>
        <Select id={`${id}-repeat`} value={s.freq} options={REPEAT_OPTIONS} onChange={(freq) => set({ freq })} />
      </Field>
      {s.freq !== "none" && (
        <div className="flex flex-col gap-3 rounded-lg border border-border p-3">
          <div className="flex items-center gap-2 text-sm text-fg">
            <label htmlFor={`${id}-interval`}>Tous les</label>
            <TextInput id={`${id}-interval`} type="number" inputMode="numeric" min={1} max={99} value={s.interval} onChange={(e) => set({ interval: e.target.value })} className="h-10 w-20" />
            <span>{INTERVAL_UNIT[s.freq]}</span>
          </div>
          {s.freq === "week" && (
            <div role="group" aria-label="Jours" className="grid grid-cols-7 gap-1">
              {WEEKDAY_SHORT.map((short, i) => {
                const weekday = i + 1;
                const on = s.weekdays.includes(weekday);
                return (
                  <button
                    key={short}
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    aria-label={WEEKDAY_NAMES[i]}
                    onClick={() => set({ weekdays: on ? s.weekdays.filter((d) => d !== weekday) : [...s.weekdays, weekday] })}
                    className={cn("focus-ring h-10 rounded-lg border text-xs font-medium transition-colors", on ? "border-brand bg-brand text-brand-foreground" : "border-border text-fg-secondary hover:bg-surface-hover")}
                  >
                    {short}
                  </button>
                );
              })}
            </div>
          )}
          <Segmented label="Fin" value={s.end} onChange={(end) => set({ end })} options={END_OPTIONS} />
          {s.end === "until" && (
            <Field label="Dernier jour" htmlFor={`${id}-until`}>
              <TextInput id={`${id}-until`} type="date" min={firstDay} value={s.until} onChange={(e) => set({ until: e.target.value })} />
            </Field>
          )}
          {s.end === "count" && (
            <div className="flex items-center gap-2 text-sm text-fg">
              <TextInput id={`${id}-count`} aria-label="Nombre de fois" type="number" inputMode="numeric" min={1} max={999} value={s.count} onChange={(e) => set({ count: e.target.value })} className="h-10 w-24" />
              <span>fois</span>
            </div>
          )}
          {recurrence && (
            <p className="flex items-center gap-1.5 text-xs text-fg-muted">
              <RepeatIcon className="size-3.5" aria-hidden />
              {recurrenceLabel(recurrence, firstDay)}
            </p>
          )}
        </div>
      )}
    </div>
  );
}

/* ───────────── rappels ───────────── */

export function RappelsField({
  id,
  value,
  allDay,
  start,
  repeats,
  who = "Les personnes et services concernés sont prévenus ; si personne n’est choisi, c’est vous.",
  onChange,
}: {
  id: string;
  value: number[];
  allDay: boolean;
  start: string;
  repeats: boolean;
  /** Who receives them. */
  who?: string;
  onChange: (v: number[]) => void;
}) {
  const units = rappelUnits(allDay);
  const [amount, setAmount] = useState("1");
  const [unitChoice, setUnit] = useState<RappelUnit>("days");
  const unit = units.find((u) => u.id === unitChoice) ?? units[0];
  const minutes = Math.trunc(Number(amount)) * unit.minutes;
  const addable = Number.isFinite(minutes) && minutes >= 0 && minutes <= RAPPEL_MAX_MINUTES && !value.includes(minutes) && value.length < EVENT_RAPPELS_MAX;
  // a rappel whose moment has passed is not sent (an event that does not repeat)
  const startsAt = start ? eventInstants({ allDay, start, end: start }).starts_at : null;
  const passed = (m: number) => !repeats && startsAt !== null && rappelAt(startsAt, allDay, m) <= Date.now();
  const sorted = [...value].sort((a, b) => b - a);
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-1.5 text-sm font-medium text-fg-secondary">Rappels</legend>
      {sorted.length > 0 && (
        <ul className="flex flex-wrap gap-1.5">
          {sorted.map((m) => (
            <li key={m} className={cn("flex h-9 items-center gap-1.5 rounded-full border border-border pl-3 pr-1 text-sm", passed(m) ? "text-fg-muted line-through" : "text-fg")}>
              <Bell className="size-3.5" aria-hidden />
              {rappelLabel(m, allDay)}
              <button type="button" onClick={() => onChange(value.filter((x) => x !== m))} aria-label={`Retirer le rappel ${rappelLabel(m, allDay)}`} className="focus-ring grid size-7 place-items-center rounded-full text-fg-muted hover:bg-surface-hover hover:text-fg">
                <X className="size-3.5" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <TextInput id={`${id}-rappel-amount`} aria-label="Combien" type="number" inputMode="numeric" min={0} value={amount} onChange={(e) => setAmount(e.target.value)} className="h-10 w-20" />
        <div className="w-36">
          <Select id={`${id}-rappel-unit`} aria-label="Unité" value={unit.id} options={units.map((u) => ({ value: u.id, label: u.label }))} onChange={setUnit} />
        </div>
        <span className="text-sm text-fg-secondary">avant</span>
        <Button type="button" variant="outline" size="touch" disabled={!addable} onClick={() => onChange([...value, minutes])} leftIcon={<Plus className="size-4" aria-hidden />}>
          Ajouter
        </Button>
      </div>
      <p className="text-xs text-fg-muted">
        {allDay ? "À 8 h, le jour dit. " : ""}
        {who}
        {repeats ? " Pour chaque occurrence." : ""}
      </p>
    </fieldset>
  );
}

/** One line of an event's details: an icon, a label, the value. */
export function Detail({ icon, label, children }: { icon: React.ReactNode; label: string; children: React.ReactNode }) {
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
