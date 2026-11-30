"use client";

import { useId, useState } from "react";
import { CalendarOff, Save, Trash2 } from "lucide-react";
import { ResponsiveSheet, SheetActions } from "@/components/app/ResponsiveSheet";
import { Button } from "@/components/ui/button";
import { Field, Select, TextInput } from "@/components/features/Forms";
import { HoursFields } from "@/components/features/hr/HoursFields";
import { ABSENCE_LABEL, formatDay, formatHours, formatLongDay, minutesOf, type AbsenceKind, type DayPlan, type Hours } from "@/lib/calendar";
import { formatDifference } from "@/lib/hours";
import { cn } from "@/lib/utils";
import type { DayInput } from "@/app/schedule-actions";

type PlanChoice = "usual" | "other" | "off";

const KIND_OPTIONS = (Object.keys(ABSENCE_LABEL) as AbsenceKind[]).map((value) => ({ value, label: ABSENCE_LABEL[value] }));

/**
 * One employee's day: what is planned (the usual hours, other hours, or a day off),
 * the hours really worked with the difference, a note, and their absence. HR only.
 * Render with a `key` per person and date.
 */
export function DayEditorSheet({
  personName,
  date,
  day,
  usual,
  pending,
  onClose,
  onSave,
  onAddAbsence,
  onRemoveAbsence,
}: {
  personName: string;
  date: string;
  day: DayPlan;
  /** The usual hours of that weekday, or null (a usual day off). */
  usual: Hours | null;
  pending: boolean;
  onClose: () => void;
  onSave: (input: DayInput) => void;
  onAddAbsence: (input: { from: string; to: string; kind: AbsenceKind; note?: string }) => void;
  onRemoveAbsence: (absenceId: number) => void;
}) {
  const id = useId();
  const [plan, setPlan] = useState<PlanChoice>(!day.changed ? "usual" : day.planned ? "other" : "off");
  const [planned, setPlanned] = useState<Hours>(day.planned ?? usual ?? { start: "07:00", end: "15:00" });
  const [worked, setWorked] = useState(day.actual !== null);
  const [actual, setActual] = useState<Hours>(day.actual ?? day.planned ?? usual ?? { start: "07:00", end: "15:00" });
  const [note, setNote] = useState(day.note ?? "");
  const [absenceTo, setAbsenceTo] = useState(date);
  const [absenceKind, setAbsenceKind] = useState<AbsenceKind>("leave");

  const effective: Hours | null = plan === "usual" ? usual : plan === "other" ? planned : null;
  const valid = (plan !== "other" || minutesOf(planned) > 0) && (!worked || minutesOf(actual) > 0);

  const choices: { value: PlanChoice; label: string; detail: string }[] = [
    { value: "usual", label: "Horaire habituel", detail: usual ? formatHours(usual) : "Jour de repos" },
    { value: "other", label: "Autres horaires ce jour-là", detail: "" },
    { value: "off", label: "Repos ce jour-là", detail: "" },
  ];

  return (
    <ResponsiveSheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={personName}
      description={formatLongDay(date)}
      footer={
        <SheetActions onCancel={onClose}>
          <Button type="submit" form={`${id}-form`} variant="primary" isLoading={pending} loadingText="Enregistrement" disabled={!valid} leftIcon={<Save className="size-4" aria-hidden />} className="justify-center">
            Enregistrer
          </Button>
        </SheetActions>
      }
    >
      <form
        id={`${id}-form`}
        className="flex flex-col gap-6"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) onSave({ plan: plan === "usual" ? "usual" : plan === "off" ? "off" : planned, actual: worked ? actual : null, note });
        }}
      >
        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-semibold text-fg">Prévu</legend>
          {choices.map((choice) => (
            <label key={choice.value} className={cn("flex cursor-pointer items-center gap-3 rounded-lg border p-3", plan === choice.value ? "border-brand bg-brand-subtle" : "border-border")}>
              <input type="radio" name={`${id}-plan`} checked={plan === choice.value} onChange={() => setPlan(choice.value)} className="focus-ring size-5 shrink-0 accent-brand" />
              <span className="min-w-0 flex-1 text-sm font-medium text-fg">{choice.label}</span>
              {choice.detail && <span className="shrink-0 text-sm tabular-nums text-fg-muted">{choice.detail}</span>}
            </label>
          ))}
          {plan === "other" && <HoursFields id={`${id}-planned`} start={planned.start} end={planned.end} onChange={(start, end) => setPlanned({ start, end })} />}
        </fieldset>

        <fieldset className="flex flex-col gap-2">
          <legend className="mb-2 text-sm font-semibold text-fg">Réalisé</legend>
          <label htmlFor={`${id}-worked`} className="flex cursor-pointer items-center gap-3 rounded-lg border border-border p-3">
            <input id={`${id}-worked`} type="checkbox" checked={worked} onChange={(e) => setWorked(e.target.checked)} className="focus-ring size-5 shrink-0 rounded border-border-strong accent-brand" />
            <span className="text-sm font-medium text-fg">Saisir les heures réellement faites</span>
          </label>
          {worked && (
            <>
              <HoursFields id={`${id}-actual`} start={actual.start} end={actual.end} shortcuts={false} onChange={(start, end) => setActual({ start, end })} />
              <p className="text-sm text-fg-secondary" aria-live="polite">
                Écart avec le prévu : <strong className="font-semibold tabular-nums text-fg">{formatDifference(minutesOf(actual), minutesOf(effective))}</strong>
              </p>
            </>
          )}
        </fieldset>

        <Field label="Note" htmlFor={`${id}-note`} hint="Facultatif">
          <TextInput id={`${id}-note`} autoComplete="off" placeholder="ex. remplace un collègue" value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </form>

      <section className="mt-6 border-t border-border pt-5">
        <h3 className="mb-3 text-sm font-semibold text-fg">Absence</h3>
        {day.absence ? (
          <div className="flex flex-wrap items-center gap-3 rounded-lg border border-border p-3">
            <CalendarOff className="size-5 shrink-0 text-warning" aria-hidden />
            <p className="min-w-0 flex-1 text-sm text-fg">
              {ABSENCE_LABEL[day.absence.kind]} {day.absence.starts_on === day.absence.ends_on ? `le ${formatDay(day.absence.starts_on)}` : `du ${formatDay(day.absence.starts_on)} au ${formatDay(day.absence.ends_on)}`}
              {day.absence.note && <span className="block text-fg-muted">{day.absence.note}</span>}
            </p>
            <Button type="button" variant="outline" size="sm" disabled={pending} onClick={() => onRemoveAbsence(day.absence!.id)} leftIcon={<Trash2 className="size-3.5 text-danger" aria-hidden />}>
              Supprimer l’absence
            </Button>
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Motif" htmlFor={`${id}-kind`}>
                <Select id={`${id}-kind`} value={absenceKind} options={KIND_OPTIONS} onChange={setAbsenceKind} />
              </Field>
              <Field label="Jusqu’au (inclus)" htmlFor={`${id}-to`}>
                <TextInput id={`${id}-to`} type="date" min={date} value={absenceTo} onChange={(e) => setAbsenceTo(e.target.value)} />
              </Field>
            </div>
            <Button
              type="button"
              variant="secondary"
              size="touch"
              disabled={pending || absenceTo < date}
              onClick={() => onAddAbsence({ from: date, to: absenceTo, kind: absenceKind })}
              leftIcon={<CalendarOff className="size-4" aria-hidden />}
              className="justify-center"
            >
              Déclarer absent à partir du {formatDay(date)}
            </Button>
          </div>
        )}
      </section>
    </ResponsiveSheet>
  );
}
