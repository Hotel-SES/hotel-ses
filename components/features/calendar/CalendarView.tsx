"use client";

import { useMemo, useState, useTransition, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, CalendarOff, ChevronLeft, ChevronRight, Clock, UserCheck } from "lucide-react";
import type { CalendarPerson, CalendarScope } from "@/lib/server/calendar";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/features/Filters";
import { Segmented } from "@/components/features/Forms";
import { Kpi, KpiGrid } from "@/components/features/Kpi";
import { EmptyState, PageStack, Panel } from "@/components/features/Panel";
import { ToneBadge } from "@/components/features/StatusBadges";
import { useJobs } from "@/components/app/HotelLists";
import { useActions } from "@/hooks/useActions";
import { avatarSrc } from "@/lib/avatar";
import {
  ABSENCE_LABEL,
  MONTH_NAMES,
  WEEKDAY_NAMES,
  WEEKDAY_SHORT,
  addDays,
  addMonths,
  dayPlan,
  formatDay,
  formatHours,
  formatLongDay,
  indexCalendar,
  minutesOf,
  onShift,
  totals,
  usualHours,
  weekdayOf,
  type AbsenceKind,
  type CalendarData,
  type CalendarIndex,
  type DayPlan,
} from "@/lib/calendar";
import { departmentLabel, plural } from "@/lib/format";
import { formatDifference, formatDuration, parseTime } from "@/lib/hours";
import { cn } from "@/lib/utils";
import { addAbsence, removeAbsence, setDay, type DayInput } from "@/app/schedule-actions";
import { DayEditorSheet } from "./DayEditorSheet";

export type CalendarViewId = "day" | "week" | "month";

const VIEW_OPTIONS: { value: CalendarViewId; label: string }[] = [
  { value: "day", label: "Jour" },
  { value: "week", label: "Semaine" },
  { value: "month", label: "Mois" },
];

const SCOPE_TEXT: Record<CalendarScope, string> = {
  hotel: "Tout l’hôtel",
  service: "Votre service",
  own: "Vos horaires",
};

/**
 * The staff calendar. « Jour »: who is working, who is available now, who is away.
 * « Semaine »: each person's seven days, planned and worked. « Mois »: the month at a
 * glance. The server sends only the people this account may see; HR opens a day to
 * change it.
 */
export function CalendarView({
  view,
  date,
  dates,
  today,
  now,
  people,
  data,
  scope,
  canEdit,
}: {
  view: CalendarViewId;
  date: string;
  dates: string[];
  today: string;
  /** The hotel's time when the page was made, "HH:MM". */
  now: string;
  people: CalendarPerson[];
  data: CalendarData;
  scope: CalendarScope;
  canEdit: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { run, flash, isPending } = useActions();
  const [loading, startLoading] = useTransition();
  const [editing, setEditing] = useState<{ person: CalendarPerson; date: string } | null>(null);
  const index = useMemo(() => indexCalendar(data), [data]);

  const service = searchParams.get("service") ?? "ALL";
  const go = (change: { view?: CalendarViewId; date?: string; service?: string }) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(change)) next.set(key, value);
    if (next.get("service") === "ALL") next.delete("service");
    startLoading(() => router.push(`${pathname}?${next.toString()}`, { scroll: false }));
  };
  const step = (direction: 1 | -1) => go({ date: view === "day" ? addDays(date, direction) : view === "week" ? addDays(date, 7 * direction) : addMonths(date, direction) });

  const services = useMemo(() => [...new Set(people.map((p) => p.department))].sort((a, b) => departmentLabel(a).localeCompare(departmentLabel(b), "fr")), [people]);
  const shown = useMemo(() => (service === "ALL" ? people : people.filter((p) => p.department === service)), [people, service]);

  const title =
    view === "day"
      ? formatLongDay(date)
      : view === "week"
        ? `Semaine du ${formatDay(dates[0])} au ${formatDay(dates[6])}`
        : `${MONTH_NAMES[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`;

  const refreshAfter = (action: () => Promise<{ success: boolean; error?: string }>, done: string) =>
    run(async () => {
      const res = await action();
      if (!res.success) {
        flash("danger", res.error || "Impossible d’enregistrer.");
        return;
      }
      setEditing(null);
      flash("success", done);
      router.refresh();
    });

  const open = canEdit ? (person: CalendarPerson, day: string) => setEditing({ person, date: day }) : undefined;

  return (
    <PageStack>
      <Panel
        title={<span className="first-letter:uppercase">{title}</span>}
        description={`${SCOPE_TEXT[scope]}${scope === "own" ? "" : ` · ${plural(shown.length, "personne")}`}`}
        icon={<CalendarDays />}
        actions={
          <div className="flex items-center gap-1">
            <Button variant="outline" size="touch" onClick={() => step(-1)} aria-label="Période précédente" className="px-2.5">
              <ChevronLeft className="size-4" aria-hidden />
            </Button>
            <Button variant="outline" size="touch" onClick={() => go({ date: today })} disabled={dates.includes(today) && (view !== "day" || date === today)}>
              Aujourd’hui
            </Button>
            <Button variant="outline" size="touch" onClick={() => step(1)} aria-label="Période suivante" className="px-2.5">
              <ChevronRight className="size-4" aria-hidden />
            </Button>
          </div>
        }
      >
        <div className="mb-4 flex flex-wrap items-end gap-3">
          <div className="w-full sm:w-72">
            <Segmented label="Vue" hideLabel value={view} onChange={(v) => go({ view: v })} options={VIEW_OPTIONS} />
          </div>
          {services.length > 1 && (
            <SelectField
              label="Service"
              value={service}
              onChange={(value) => go({ service: value })}
              options={[{ value: "ALL", label: "Tous les services" }, ...services.map((code) => ({ value: code, label: departmentLabel(code) }))]}
            />
          )}
        </div>

        {/* another period or view on its way: a bar along the top, the current one dims */}
        <div className="relative" aria-busy={loading}>
          {loading && (
            <span className="pointer-events-none absolute inset-x-0 -top-2 z-10 h-0.5 overflow-hidden rounded-full bg-surface-hover" aria-hidden>
              <span className="block h-full w-1/3 animate-[loading-bar_1s_ease-in-out_infinite] bg-brand" />
            </span>
          )}
          <div className={cn("transition-opacity", loading && "pointer-events-none opacity-50")}>
        {shown.length === 0 ? (
          <EmptyState icon={<CalendarDays />} title="Personne à afficher" description={scope === "own" ? "Votre compte n’a pas encore de fiche d’employé." : "Aucun employé dans ce service."} />
        ) : view === "day" ? (
          <DayView people={shown} index={index} date={date} isToday={date === today} now={now} showKind={canEdit} onOpen={open} />
        ) : view === "week" ? (
          <WeekView people={shown} index={index} dates={dates} today={today} showKind={canEdit} onOpen={open} />
        ) : (
          <MonthView people={shown} index={index} dates={dates} date={date} today={today} single={shown.length === 1} onPick={(day) => go({ view: "day", date: day })} />
        )}
          </div>
        </div>
      </Panel>

      {editing && (
        <DayEditorSheet
          key={`${editing.person.id}-${editing.date}`}
          personName={editing.person.full_name}
          date={editing.date}
          day={dayPlan(index, editing.person.id, editing.date)}
          usual={usualHours(index, editing.person.id, weekdayOf(editing.date))}
          pending={isPending}
          onClose={() => setEditing(null)}
          onSave={(input: DayInput) => refreshAfter(() => setDay(editing.person.id, editing.date, input), `${editing.person.full_name}, ${formatDay(editing.date)} : enregistré.`)}
          onAddAbsence={(input: { from: string; to: string; kind: AbsenceKind }) => refreshAfter(() => addAbsence(editing.person.id, input), `${editing.person.full_name} : absence déclarée.`)}
          onRemoveAbsence={(absenceId) => refreshAfter(() => removeAbsence(absenceId), `${editing.person.full_name} : absence supprimée.`)}
        />
      )}
    </PageStack>
  );
}

/* ───────────── shared pieces ───────────── */

function Person({ person, detail }: { person: CalendarPerson; detail?: ReactNode }) {
  const jobs = useJobs();
  return (
    <span className="flex min-w-0 items-center gap-2.5">
      <Avatar src={avatarSrc({ username: person.username, staffId: person.id })} name={person.full_name} />
      <span className="min-w-0">
        <span className="block truncate text-sm font-medium text-fg">{person.full_name}</span>
        <span className="block truncate text-xs text-fg-muted">{detail ?? jobs.label(person.role)}</span>
      </span>
    </span>
  );
}

/** What a day says in a few words: hours, a day off, or the absence (its reason only for HR). */
function daySummary(day: DayPlan, showKind: boolean): { text: string; tone: "work" | "off" | "away" } {
  if (day.absence) return { text: showKind ? ABSENCE_LABEL[day.absence.kind] : "Absent", tone: "away" };
  if (day.planned) return { text: formatHours(day.planned), tone: "work" };
  return { text: "Repos", tone: "off" };
}

const TONE_CLASS = { work: "text-fg", off: "text-fg-subtle", away: "text-warning" } as const;

/* ───────────── day ───────────── */

/** A 24-hour bar with the person's shift on it, and the time now as a line. */
function DayBar({ index, staffId, date, nowMinute }: { index: CalendarIndex; staffId: number; date: string; nowMinute: number | null }) {
  const segments: { from: number; to: number }[] = [];
  const add = (hours: { start: string; end: string } | null, carried: boolean) => {
    const from = hours ? parseTime(hours.start) : null;
    const to = hours ? parseTime(hours.end) : null;
    if (from === null || to === null) return;
    if (carried) {
      if (from > to) segments.push({ from: 0, to });
    } else segments.push(from < to ? { from, to } : { from, to: 1440 });
  };
  const today = dayPlan(index, staffId, date);
  const yesterday = dayPlan(index, staffId, addDays(date, -1));
  if (!today.absence) {
    if (!yesterday.absence) add(yesterday.planned, true);
    add(today.planned, false);
  }
  return (
    <span className="relative block h-2 w-full overflow-hidden rounded-full bg-surface-hover" aria-hidden>
      {segments.map((s) => (
        <span key={`${s.from}-${s.to}`} className="absolute inset-y-0 rounded-full bg-brand" style={{ left: `${(s.from / 1440) * 100}%`, width: `${((s.to - s.from) / 1440) * 100}%` }} />
      ))}
      {nowMinute !== null && <span className="absolute inset-y-0 w-0.5 bg-danger-solid" style={{ left: `${(nowMinute / 1440) * 100}%` }} />}
    </span>
  );
}

function DayView({
  people,
  index,
  date,
  isToday,
  now,
  showKind,
  onOpen,
}: {
  people: CalendarPerson[];
  index: CalendarIndex;
  date: string;
  isToday: boolean;
  now: string;
  showKind: boolean;
  onOpen?: (person: CalendarPerson, date: string) => void;
}) {
  const nowMinute = isToday ? parseTime(now) : null;
  const rows = useMemo(
    () =>
      people
        .map((person) => {
          const day = dayPlan(index, person.id, date);
          return { person, day, working: !day.absence && day.planned !== null, here: isToday && onShift(index, person.id, date, now) };
        })
        .sort((a, b) => Number(b.working) - Number(a.working) || (a.day.planned?.start ?? "99").localeCompare(b.day.planned?.start ?? "99") || a.person.full_name.localeCompare(b.person.full_name, "fr")),
    [people, index, date, isToday, now]
  );
  const working = rows.filter((r) => r.working);
  const away = rows.filter((r) => r.day.absence);
  const byService = useMemo(() => {
    const groups = new Map<string, typeof rows>();
    for (const row of rows) groups.set(row.person.department, [...(groups.get(row.person.department) ?? []), row]);
    return [...groups.entries()].sort((a, b) => departmentLabel(a[0]).localeCompare(departmentLabel(b[0]), "fr"));
  }, [rows]);

  return (
    <div className="flex flex-col gap-5">
      {people.length > 1 && (
        <KpiGrid>
          {isToday && <Kpi label="En poste maintenant" value={rows.filter((r) => r.here).length} hint={`À ${now}`} tone="success" icon={<UserCheck />} />}
          <Kpi label="Prévus ce jour" value={working.length} hint={`Sur ${plural(people.length, "personne")}`} tone="info" icon={<Clock />} />
          <Kpi label="Absents" value={away.length} hint="Congé, maladie ou autre" tone={away.length ? "warning" : "neutral"} icon={<CalendarOff />} />
          <Kpi label="En repos" value={people.length - working.length - away.length} hint="Rien de prévu ce jour" tone="neutral" icon={<CalendarDays />} />
        </KpiGrid>
      )}
      {byService.map(([code, group]) => (
        <section key={code} aria-label={departmentLabel(code)}>
          {people.length > 1 && (
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-fg-muted">
              {departmentLabel(code)} · {plural(group.filter((r) => r.working).length, "prévu")}
            </h3>
          )}
          <ul className="flex flex-col divide-y divide-border-subtle rounded-lg border border-border">
            {group.map(({ person, day, here }) => {
              const summary = daySummary(day, showKind);
              const body = (
                <>
                  <span className="flex min-w-0 flex-1 items-center gap-3">
                    <Person person={person} />
                  </span>
                  <span className="flex w-full flex-col gap-1.5 sm:w-64">
                    <span className="flex items-center justify-between gap-2 text-sm">
                      <span className={cn("tabular-nums", TONE_CLASS[summary.tone])}>
                        {summary.text}
                        {day.changed && !day.absence && <span className="ml-1.5 text-xs text-fg-muted">(modifié)</span>}
                      </span>
                      {here && (
                        <ToneBadge tone="success">En poste</ToneBadge>
                      )}
                    </span>
                    <DayBar index={index} staffId={person.id} date={date} nowMinute={nowMinute} />
                  </span>
                </>
              );
              return (
                <li key={person.id}>
                  {onOpen ? (
                    <button type="button" onClick={() => onOpen(person, date)} className="focus-ring flex w-full flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5 text-left transition-colors hover:bg-surface-hover">
                      {body}
                    </button>
                  ) : (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5">{body}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}

/* ───────────── week ───────────── */

/** One day of one person in the week: planned, then worked with the difference. */
function WeekCell({ day, showKind }: { day: DayPlan; showKind: boolean }) {
  const summary = daySummary(day, showKind);
  return (
    <span className="flex flex-col items-center gap-0.5 leading-tight">
      <span className={cn("whitespace-nowrap text-xs tabular-nums", TONE_CLASS[summary.tone], day.changed && !day.absence && "underline decoration-dotted underline-offset-2")}>{summary.text}</span>
      {day.actual && (
        <span className="whitespace-nowrap text-[11px] tabular-nums text-fg-muted">
          fait {formatHours(day.actual)}
          <span className="ml-1 font-medium text-fg-secondary">{formatDifference(minutesOf(day.actual), day.absence ? 0 : minutesOf(day.planned))}</span>
        </span>
      )}
    </span>
  );
}

function WeekTotal({ index, staffId, dates }: { index: CalendarIndex; staffId: number; dates: string[] }) {
  const sum = totals(index, staffId, dates);
  return (
    <span className="flex flex-col items-end leading-tight">
      <span className="text-sm font-medium tabular-nums text-fg">{formatDuration(sum.planned)}</span>
      {sum.daysEntered > 0 && <span className="text-[11px] tabular-nums text-fg-muted">écart {formatDifference(sum.worked, sum.plannedWhereWorked)}</span>}
    </span>
  );
}

function WeekView({
  people,
  index,
  dates,
  today,
  showKind,
  onOpen,
}: {
  people: CalendarPerson[];
  index: CalendarIndex;
  dates: string[];
  today: string;
  showKind: boolean;
  onOpen?: (person: CalendarPerson, date: string) => void;
}) {
  // One person: a list of seven days reads better than a one-row table, on any screen.
  if (people.length === 1) {
    const person = people[0];
    const sum = totals(index, person.id, dates);
    return (
      <div className="flex flex-col gap-3">
        <ul className="flex flex-col divide-y divide-border-subtle rounded-lg border border-border">
          {dates.map((date) => {
            const day = dayPlan(index, person.id, date);
            const summary = daySummary(day, showKind);
            const body = (
              <>
                <span className="min-w-0 flex-1">
                  <span className={cn("block text-sm font-medium", date === today ? "text-brand" : "text-fg")}>
                    {WEEKDAY_NAMES[weekdayOf(date) - 1]} {Number(date.slice(8))}
                    {date === today && " · aujourd’hui"}
                  </span>
                  {day.note && <span className="block truncate text-xs text-fg-muted">{day.note}</span>}
                </span>
                <span className="flex flex-col items-end leading-tight">
                  <span className={cn("text-sm tabular-nums", TONE_CLASS[summary.tone])}>{summary.text}</span>
                  {day.actual && (
                    <span className="text-xs tabular-nums text-fg-muted">
                      fait {formatHours(day.actual)} ({formatDifference(minutesOf(day.actual), day.absence ? 0 : minutesOf(day.planned))})
                    </span>
                  )}
                </span>
              </>
            );
            return (
              <li key={date}>
                {onOpen ? (
                  <button type="button" onClick={() => onOpen(person, date)} className="focus-ring flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-surface-hover">
                    {body}
                  </button>
                ) : (
                  <div className="flex min-h-14 items-center gap-3 px-3 py-2">{body}</div>
                )}
              </li>
            );
          })}
        </ul>
        <p className="text-sm text-fg-secondary">
          Prévu cette semaine : <strong className="font-semibold tabular-nums text-fg">{formatDuration(sum.planned)}</strong>
          {sum.daysEntered > 0 && (
            <>
              {" "}
              · écart sur {plural(sum.daysEntered, "jour saisi", "jours saisis")} : <strong className="font-semibold tabular-nums text-fg">{formatDifference(sum.worked, sum.plannedWhereWorked)}</strong>
            </>
          )}
        </p>
      </div>
    );
  }

  return (
    <div className="-mx-4 overflow-x-auto md:-mx-5">
      <table className="w-full min-w-[60rem] border-collapse text-sm">
        <thead>
          <tr className="border-b border-border text-xs text-fg-muted">
            <th scope="col" className="sticky left-0 z-10 bg-surface px-4 py-2 text-left font-medium md:px-5">
              Employé
            </th>
            {dates.map((date) => (
              <th key={date} scope="col" className={cn("px-1 py-2 text-center font-medium", date === today && "text-brand")}>
                {WEEKDAY_SHORT[weekdayOf(date) - 1]} {Number(date.slice(8))}
              </th>
            ))}
            <th scope="col" className="px-4 py-2 text-right font-medium md:px-5">
              Semaine
            </th>
          </tr>
        </thead>
        <tbody>
          {people.map((person) => (
            <tr key={person.id} className="border-b border-border-subtle last:border-b-0">
              <th scope="row" className="sticky left-0 z-10 max-w-[12rem] bg-surface px-4 py-2 text-left font-normal md:px-5">
                <Person person={person} />
              </th>
              {dates.map((date) => {
                const day = dayPlan(index, person.id, date);
                return (
                  <td key={date} className={cn("px-1 py-1.5 text-center", date === today && "bg-brand-subtle/40")}>
                    {onOpen ? (
                      <button
                        type="button"
                        onClick={() => onOpen(person, date)}
                        aria-label={`${person.full_name}, ${formatLongDay(date)} : ${daySummary(day, showKind).text}. Modifier`}
                        className="focus-ring min-h-10 w-full rounded-md px-1 py-1 transition-colors hover:bg-surface-hover"
                      >
                        <WeekCell day={day} showKind={showKind} />
                      </button>
                    ) : (
                      <WeekCell day={day} showKind={showKind} />
                    )}
                  </td>
                );
              })}
              <td className="px-4 py-2 md:px-5">
                <WeekTotal index={index} staffId={person.id} dates={dates} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/* ───────────── month ───────────── */

function MonthView({
  people,
  index,
  dates,
  date,
  today,
  single,
  onPick,
}: {
  people: CalendarPerson[];
  index: CalendarIndex;
  dates: string[];
  date: string;
  today: string;
  /** One person: each day shows their hours. Several: how many work and how many are away. */
  single: boolean;
  onPick: (date: string) => void;
}) {
  const month = date.slice(0, 7);
  return (
    <div>
      <div className="grid grid-cols-7 gap-1 pb-1 text-center text-xs font-medium text-fg-muted" aria-hidden>
        {WEEKDAY_SHORT.map((name) => (
          <span key={name}>{name}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {dates.map((day) => {
          const plans = people.map((p) => dayPlan(index, p.id, day));
          const working = plans.filter((d) => !d.absence && d.planned).length;
          const away = plans.filter((d) => d.absence).length;
          const own = single ? plans[0] : null;
          const label = own ? daySummary(own, false).text : `${plural(working, "prévu")}${away ? `, ${plural(away, "absent")}` : ""}`;
          return (
            <button
              key={day}
              type="button"
              onClick={() => onPick(day)}
              aria-label={`${formatLongDay(day)} : ${label}. Ouvrir la journée`}
              className={cn(
                "focus-ring flex min-h-16 flex-col items-start gap-1 rounded-lg border p-1.5 text-left transition-colors hover:bg-surface-hover sm:min-h-20 sm:p-2",
                day === today ? "border-brand" : "border-border",
                !day.startsWith(month) && "opacity-45"
              )}
            >
              <span className={cn("text-xs font-semibold tabular-nums", day === today ? "text-brand" : "text-fg")}>{Number(day.slice(8))}</span>
              {own ? (
                <span className={cn("text-[11px] leading-tight tabular-nums", TONE_CLASS[daySummary(own, false).tone])}>
                  {own.absence ? "Absent" : own.planned ? (
                    <>
                      {own.planned.start}
                      <span className="hidden sm:inline"> – {own.planned.end}</span>
                    </>
                  ) : (
                    "Repos"
                  )}
                </span>
              ) : (
                <>
                  <span className="text-[11px] leading-tight tabular-nums text-fg-secondary">
                    {working}
                    <span className="hidden sm:inline"> en poste</span>
                  </span>
                  {away > 0 && (
                    <span className="text-[11px] leading-tight tabular-nums text-warning">
                      {away}
                      <span className="hidden sm:inline"> {away > 1 ? "absents" : "absent"}</span>
                      <span className="sm:hidden"> abs.</span>
                    </span>
                  )}
                </>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
