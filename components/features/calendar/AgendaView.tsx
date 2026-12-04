"use client";

import { useId, useMemo, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Bell, Briefcase, CalendarDays, Check, ChevronLeft, ChevronRight, Coffee, Pencil, Plane, Plus, Trash2 } from "lucide-react";
import { ResponsiveSheet, SheetActions } from "@/components/app/ResponsiveSheet";
import { Button } from "@/components/ui/button";
import { DateTimeField } from "@/components/features/DateTimeField";
import { Field, Segmented, Select, TextArea, TextInput } from "@/components/features/Forms";
import { PageStack, Panel } from "@/components/features/Panel";
import { useActions } from "@/hooks/useActions";
import { ABSENCE_LABEL, MONTH_NAMES, WEEKDAY_NAMES, WEEKDAY_SHORT, addDays, addMonths, formatDay, formatHours, weekdayOf, type DayPlan } from "@/lib/calendar";
import { formatTime, toHotelDateTimeValue } from "@/lib/datetime";
import { REMINDER_NOTE_MAX, REMINDER_TITLE_MAX, reminderDay, type Reminder } from "@/lib/reminders";
import { cn } from "@/lib/utils";
import { addReminder, deleteReminder, setReminderDone, updateReminder } from "@/app/reminder-actions";

export type AgendaViewId = "week" | "month";

const VIEW_OPTIONS: { value: AgendaViewId; label: string }[] = [
  { value: "week", label: "Semaine" },
  { value: "month", label: "Mois" },
];

const firstName = (name: string | null) => name?.split(" ")[0] ?? "un ancien collaborateur";

/**
 * The agenda, for everyone: one's own work time each day (hours, day off, absence, as
 * the service's planning has it), reminders, one's own or left by a colleague, and
 * those left for others (meetings will join them), by week or month. A reminder
 * becomes a notification when it falls due.
 */
export function AgendaView({
  view,
  date,
  dates,
  today,
  agenda,
  people,
}: {
  view: AgendaViewId;
  date: string;
  dates: string[];
  today: string;
  agenda: { staffId: number | null; reminders: Reminder[]; work: Record<string, DayPlan> };
  /** Colleagues one may leave a reminder for; empty when the role may not. */
  people: { id: number; full_name: string }[];
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { run, flash, isPending } = useActions();
  const [loading, startLoading] = useTransition();
  const [form, setForm] = useState<{ reminder: Reminder | null; at: string } | null>(null);
  const me = agenda.staffId;
  const byDay = useMemo(() => {
    const map = new Map<string, Reminder[]>();
    for (const r of agenda.reminders) map.set(reminderDay(r), [...(map.get(reminderDay(r)) ?? []), r]);
    return map;
  }, [agenda.reminders]);

  const go = (change: { view?: AgendaViewId; date?: string }) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(change)) next.set(key, value);
    startLoading(() => router.push(`${pathname}?${next.toString()}`, { scroll: false }));
  };
  const step = (direction: 1 | -1) => go({ date: view === "week" ? addDays(date, 7 * direction) : addMonths(date, direction) });
  const title = view === "week" ? `Semaine du ${formatDay(dates[0])} au ${formatDay(dates[6])}` : `${MONTH_NAMES[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`;

  const save = (action: () => Promise<{ success: boolean; error?: string }>, done?: string) =>
    run(async () => {
      const res = await action();
      if (!res.success) return flash("danger", res.error || "Impossible d’enregistrer.");
      setForm(null);
      if (done) flash("success", done);
      router.refresh();
    });

  // a new reminder: on the day looked at, at the next round hour (9:00 on another day)
  const newAt = (day: string) => {
    const hour = day === today ? Math.min(Number(formatTime(Date.now()).slice(0, 2)) + 1, 23) : 9;
    return `${day}T${String(hour).padStart(2, "0")}:00`;
  };

  return (
    <PageStack>
      <Panel
        title={<span className="first-letter:uppercase">{title}</span>}
        description={people.length ? "Vos horaires, vos rappels, ceux qu’on vous laisse et ceux que vous laissez à vos collègues." : "Vos horaires, vos rappels, et ceux qu’on vous laisse."}
        icon={<CalendarDays />}
        actions={
          <div className="flex flex-wrap items-center gap-1">
            <Button variant="outline" size="touch" onClick={() => step(-1)} aria-label="Période précédente" className="px-2.5">
              <ChevronLeft className="size-4" aria-hidden />
            </Button>
            <Button variant="outline" size="touch" onClick={() => go({ date: today })} disabled={dates.includes(today)}>
              Aujourd’hui
            </Button>
            <Button variant="outline" size="touch" onClick={() => step(1)} aria-label="Période suivante" className="px-2.5">
              <ChevronRight className="size-4" aria-hidden />
            </Button>
            <Button variant="primary" size="touch" onClick={() => setForm({ reminder: null, at: newAt(dates.includes(today) ? today : dates[0]) })} leftIcon={<Plus className="size-4" aria-hidden />}>
              Rappel
            </Button>
          </div>
        }
      >
        <div className="mb-4 w-full sm:w-56">
          <Segmented label="Vue" hideLabel value={view} onChange={(v) => go({ view: v })} options={VIEW_OPTIONS} />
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
            {dates.map((day) => {
              const reminders = byDay.get(day) ?? [];
              return (
                <li key={day} className={cn("flex gap-4 p-3 sm:p-4", day === today && "bg-surface-hover/50")}>
                  <div className="w-12 shrink-0 text-center">
                    <p className="text-xs font-medium uppercase text-fg-muted">{WEEKDAY_SHORT[weekdayOf(day) - 1]}</p>
                    <p className={cn("mx-auto mt-0.5 grid size-9 place-items-center rounded-full text-lg font-semibold tabular-nums", day === today ? "bg-brand text-brand-foreground" : "text-fg")}>{Number(day.slice(8))}</p>
                  </div>
                  <div className="flex min-w-0 flex-1 flex-col justify-center gap-2">
                    {agenda.work[day] && <WorkLine plan={agenda.work[day]} />}
                    {reminders.map((r) => (
                      <ReminderLine
                        key={r.id}
                        reminder={r}
                        me={me}
                        pending={isPending}
                        onToggle={() => save(() => setReminderDone(r.id, !r.done_at))}
                        onEdit={() => setForm({ reminder: r, at: toHotelDateTimeValue(r.remind_at) })}
                        onDelete={() => save(() => deleteReminder(r.id), "Rappel supprimé.")}
                      />
                    ))}
                    <button
                      type="button"
                      onClick={() => setForm({ reminder: null, at: newAt(day) })}
                      className="focus-ring flex h-8 w-fit items-center gap-1.5 rounded-md px-2 text-xs text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
                    >
                      <Plus className="size-3.5" aria-hidden />
                      {reminders.length ? "Ajouter un rappel" : "Rien de prévu · ajouter un rappel"}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        ) : (
          <MonthGrid dates={dates} month={date.slice(0, 7)} today={today} remindersOf={(day) => byDay.get(day) ?? []} workOf={(day) => agenda.work[day]} onPick={(day) => go({ view: "week", date: day })} />
        )}
          </div>
        </div>
      </Panel>

      {form && (
        <ReminderSheet
          key={form.reminder?.id ?? "new"}
          reminder={form.reminder}
          at={form.at}
          me={me}
          people={people}
          pending={isPending}
          onClose={() => setForm(null)}
          onSave={(input) =>
            save(
              () => (form.reminder ? updateReminder(form.reminder.id, input) : addReminder(input)),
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

/** One's own work time that day: hours, a day off, or an absence. */
function WorkLine({ plan }: { plan: DayPlan }) {
  const [icon, text] = plan.absence
    ? [<Plane key="i" className="size-4" aria-hidden />, ABSENCE_LABEL[plan.absence.kind]]
    : plan.planned
      ? [<Briefcase key="i" className="size-4" aria-hidden />, `Travail ${formatHours(plan.planned)}`]
      : [<Coffee key="i" className="size-4" aria-hidden />, "Repos"];
  return (
    <p className={cn("flex w-fit items-center gap-2 rounded-lg px-2.5 py-1.5 text-sm font-medium", plan.absence ? "bg-warning-subtle text-warning" : plan.planned ? "bg-brand-subtle text-brand" : "bg-surface-hover text-fg-muted")}>
      {icon}
      {text}
      {plan.changed && !plan.absence && <span className="text-xs font-normal opacity-80">· modifié</span>}
      {plan.note && <span className="text-xs font-normal opacity-80">· {plan.note}</span>}
    </p>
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
}: {
  reminder: Reminder;
  me: number | null;
  pending: boolean;
  onToggle: () => void;
  onEdit: () => void;
  onDelete: () => void;
}) {
  const done = Boolean(r.done_at);
  const forMe = r.staff_id === me;
  const mine = r.created_by_staff_id === me;
  const who = forMe && !mine ? `De la part de ${r.by_name ?? "un ancien collaborateur"}` : !forMe ? `Pour ${r.for_name ?? "un ancien collaborateur"}` : null;
  return (
    <div className="flex items-start gap-2 rounded-lg border border-border bg-surface px-2.5 py-2">
      {forMe ? (
        <button
          type="button"
          role="checkbox"
          aria-checked={done}
          aria-label={done ? "Marquer comme à faire" : "Marquer comme fait"}
          disabled={pending}
          onClick={onToggle}
          className={cn("focus-ring mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border-2 transition-colors", done ? "border-brand bg-brand text-brand-foreground" : "border-border-strong hover:border-fg-muted")}
        >
          {done && <Check className="size-3" strokeWidth={3} aria-hidden />}
        </button>
      ) : (
        // left for a colleague: they tick it, the author sees whether they did
        <span className={cn("mt-0.5 grid size-5 shrink-0 place-items-center rounded-full border-2", done ? "border-fg-muted bg-fg-muted text-bg" : "border-dashed border-border-strong")} aria-label={done ? `${firstName(r.for_name)} l’a fait` : `En attente de ${firstName(r.for_name)}`}>
          {done && <Check className="size-3" strokeWidth={3} aria-hidden />}
        </span>
      )}
      <div className="min-w-0 flex-1">
        <p className={cn("text-sm", done ? "text-fg-muted line-through" : "text-fg")}>
          <span className="mr-2 font-medium tabular-nums">{formatTime(r.remind_at)}</span>
          {r.title}
        </p>
        {who && <p className="mt-0.5 text-xs font-medium text-fg-secondary">{who}</p>}
        {r.note && <p className="mt-0.5 whitespace-pre-wrap text-xs text-fg-muted">{r.note}</p>}
        {r.notified_at && !done && (
          <p className="mt-0.5 flex items-center gap-1 text-xs text-fg-muted">
            <Bell className="size-3" aria-hidden />
            Rappel envoyé
          </p>
        )}
      </div>
      <div className="flex shrink-0 gap-0.5">
        {mine && (
          <Button variant="ghost" size="icon-sm" onClick={onEdit} aria-label={`Modifier le rappel ${r.title}`} disabled={pending}>
            <Pencil className="size-4" aria-hidden />
          </Button>
        )}
        <Button variant="ghost" size="icon-sm" onClick={onDelete} aria-label={`Supprimer le rappel ${r.title}`} disabled={pending} className="hover:bg-danger-subtle hover:text-danger">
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
  remindersOf,
  workOf,
  onPick,
}: {
  dates: string[];
  month: string;
  today: string;
  remindersOf: (day: string) => Reminder[];
  workOf: (day: string) => DayPlan | undefined;
  onPick: (day: string) => void;
}) {
  return (
    <div className="overflow-hidden rounded-xl border border-border">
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
          const work = workOf(day);
          const outside = !day.startsWith(month);
          return (
            <button
              key={day}
              type="button"
              onClick={() => onPick(day)}
              aria-label={`${formatDay(day)}${work ? ` : ${workShort(work)}` : ""}${open.length ? ` : ${open.length} rappel${open.length > 1 ? "s" : ""}` : ""}. Voir la semaine`}
              className={cn("focus-ring flex min-h-20 flex-col gap-1 border-b border-r border-border p-1.5 text-left transition-colors hover:bg-surface-hover [&:nth-child(7n)]:border-r-0", outside && "opacity-45")}
            >
              <span className={cn("grid size-6 place-items-center rounded-full text-xs font-semibold tabular-nums", day === today ? "bg-brand text-brand-foreground" : "text-fg")}>{Number(day.slice(8))}</span>
              {work && (
                <span className={cn("truncate rounded px-1 text-[11px] font-medium tabular-nums", work.absence ? "bg-warning-subtle text-warning" : work.planned ? "bg-brand-subtle text-brand" : "text-fg-muted")} aria-hidden>
                  {workShort(work)}
                </span>
              )}
              {open.slice(0, 2).map((r) => (
                <span key={r.id} className="truncate rounded bg-surface-hover px-1 text-[11px] text-fg-secondary">
                  {formatTime(r.remind_at)} {r.title}
                </span>
              ))}
              {open.length > 2 && <span className="text-[11px] text-fg-muted">+{open.length - 2}</span>}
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
  me,
  people,
  pending,
  onClose,
  onSave,
}: {
  reminder: Reminder | null;
  at: string;
  me: number | null;
  people: { id: number; full_name: string }[];
  pending: boolean;
  onClose: () => void;
  onSave: (input: { title: string; note: string; at: string; forStaffId: number | null }) => void;
}) {
  const id = useId();
  const [title, setTitle] = useState(reminder?.title ?? "");
  const [note, setNote] = useState(reminder?.note ?? "");
  const [at, setAt] = useState(initialAt);
  const [forWhom, setForWhom] = useState("me");
  const forOptions = useMemo(
    () => [{ value: "me", label: "Moi" }, ...people.filter((p) => p.id !== me).map((p) => ({ value: String(p.id), label: p.full_name }))],
    [people, me]
  );
  const forStaffId = forWhom === "me" ? null : Number(forWhom);
  return (
    <ResponsiveSheet
      open
      onOpenChange={(o) => !o && onClose()}
      title={reminder ? "Modifier le rappel" : "Nouveau rappel"}
      description={forStaffId ? "Le rappel apparaît aussi dans son agenda ; la personne est prévenue maintenant, puis à l’heure choisie." : "Vous recevez une notification à l’heure choisie."}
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
          if (title.trim() && at) onSave({ title, note, at, forStaffId });
        }}
      >
        {!reminder && people.length > 0 && (
          <Field label="Pour" htmlFor={`${id}-for`}>
            <Select id={`${id}-for`} value={forWhom} options={forOptions} onChange={setForWhom} />
          </Field>
        )}
        <Field label={forStaffId ? "Lui rappeler de" : "Me rappeler de"} htmlFor={`${id}-title`}>
          <TextInput id={`${id}-title`} required autoFocus maxLength={REMINDER_TITLE_MAX} placeholder="ex. Appeler le fournisseur de linge" value={title} onChange={(e) => setTitle(e.target.value)} />
        </Field>
        <DateTimeField id={`${id}-at`} label="Quand" value={at} onChange={setAt} required />
        <Field label="Note" htmlFor={`${id}-note`} hint="Facultatif">
          <TextArea id={`${id}-note`} maxLength={REMINDER_NOTE_MAX} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
      </form>
    </ResponsiveSheet>
  );
}
