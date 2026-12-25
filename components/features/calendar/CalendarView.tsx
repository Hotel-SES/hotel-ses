"use client";

import { HotelTimeNote } from "@/components/app/HotelTimeNote";
import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, Paintbrush } from "lucide-react";
import type { CalendarPerson } from "@/lib/server/calendar";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/features/Filters";
import { EmptyState, PageStack } from "@/components/features/Panel";
import { Lines, PeriodNav, Section } from "@/components/features/PageParts";
import { TabBar } from "@/components/ui/tab-bar";
import { ChefBadge } from "@/components/features/StatusBadges";
import { useJobs, useServices } from "@/components/app/HotelLists";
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
  type Paint,
  formatShortDay,
  formatSpan,
  shortHours,
  shiftPart,
  type ShiftPart,
  paintLabel,
} from "@/lib/calendar";
import { plural } from "@/lib/format";
import { formatDifference, formatDuration } from "@/lib/hours";
import { cn } from "@/lib/utils";
import { addAbsence, paintDays, removeAbsence, setDay, type CellSeen, type DayInput, type DaySeen } from "@/app/schedule-actions";
import { DayEditorSheet } from "./DayEditorSheet";
import { PaintBar } from "./PaintBar";

/** "12:2026-12-14": one person's day. */
const cellKey = (staffId: number, date: string) => staffId + ":" + date;

/*
 * What the planning shows of a day, sent with a save: the save applies only if the day is
 * still like that, so a colleague's change made meanwhile is never overwritten unseen
 * (app/schedule-actions.ts, lib/server/clash.ts).
 */

/** The day's own row as shown (null: none), for the day editor: its save rewrites the whole row. */
function daySeen(index: CalendarIndex, staffId: number, date: string): DaySeen | null {
  const entry = index.entries.get(cellKey(staffId, date));
  return entry ? { is_day_off: entry.is_day_off, planned_start: entry.planned_start, planned_end: entry.planned_end, actual_start: entry.actual_start, actual_end: entry.actual_end, note: entry.note } : null;
}

/** A cell as shown, for painting: the day's own plan and every absence over it. */
function cellSeen(index: CalendarIndex, staffId: number, date: string): CellSeen {
  const entry = index.entries.get(cellKey(staffId, date));
  return {
    off: entry?.is_day_off ?? false,
    start: entry?.planned_start ?? null,
    end: entry?.planned_end ?? null,
    absences: (index.absences.get(staffId) ?? []).filter((a) => a.starts_on <= date && date <= a.ends_on).map((a) => a.id),
  };
}

/**
 * The days a stroke crossed from `from` to `to`: a fast swipe skips cells between two
 * pointer events, so the days of the same person in between are filled in.
 */
function strokeSpan(from: string | null, to: string): string[] {
  if (!from) return [to];
  const [a, d1] = from.split(":");
  const [b, d2] = to.split(":");
  if (a !== b || d1 === d2) return [to];
  const [lo, hi] = d1 < d2 ? [d1, d2] : [d2, d1];
  const keys: string[] = [];
  for (let d = lo; d <= hi && keys.length < 62; d = addDays(d, 1)) keys.push(a + ":" + d);
  return keys;
}

/**
 * Paint mode: with a value chosen, a tap chooses a day instead of opening it. With a
 * mouse or a pen, a drag across days chooses them all (or removes them, when it starts
 * on a chosen day). A finger only taps: its swipe still scrolls the page and the week.
 */
interface Painting {
  /** "Nuit 23:00 – 07:00": for the day list. */
  preview: string;
  /** "23:00 – 07:00": fits a week cell without widening its column. */
  short: string;
  /** The chosen days, each with what it showed when chosen. */
  selected: ReadonlyMap<string, CellSeen>;
  /** Pointer down on a day: starts a stroke. */
  down: (key: string) => void;
  /** Keyboard (Enter, Space) on a day: toggles it. */
  toggle: (key: string) => void;
}

/** Follows a mouse or pen stroke across days. */
function useStroke(enabled: boolean, onOver: (key: string) => void) {
  /** The last day the stroke is on, or null when no stroke runs. */
  const active = useRef<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    const up = () => {
      active.current = null;
    };
    const move = (e: PointerEvent) => {
      if (!active.current) return;
      const key = (document.elementFromPoint(e.clientX, e.clientY) as HTMLElement | null)?.closest<HTMLElement>("[data-cell]")?.dataset.cell;
      if (!key || key === active.current) return;
      for (const k of strokeSpan(active.current, key)) onOver(k);
      active.current = key;
    };
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", up);
    window.addEventListener("pointermove", move);
    return () => {
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", up);
      window.removeEventListener("pointermove", move);
    };
  }, [enabled, onOver]);
  return active;
}

/** The props a day button gets: in paint mode it is chosen, not opened. */
/** The kind of the last pointer pressed on a day: a click after a touch is a tap. */
let lastPointer = "";

function cellProps(painting: Painting | null, key: string, open: () => void) {
  if (!painting) return { onClick: open };
  return {
    "data-cell": key,
    "aria-pressed": painting.selected.has(key),
    onPointerDown: (e: React.PointerEvent<HTMLElement>) => {
      lastPointer = e.pointerType;
      if (e.pointerType === "touch" || e.button !== 0) return;
      e.preventDefault(); // no text selection while dragging
      painting.down(key);
    },
    // a mouse or pen press was handled on pointer down; a tap (no scroll) or the keyboard toggles here
    onClick: (e: React.MouseEvent) => {
      if (e.detail === 0 || lastPointer === "touch") painting.toggle(key);
    },
  };
}

export type CalendarViewId = "day" | "week" | "month";

const VIEW_OPTIONS: { id: CalendarViewId; label: string }[] = [
  { id: "day", label: "Jour" },
  { id: "week", label: "Semaine" },
  { id: "month", label: "Mois" },
];

/**
 * The staff calendar. « Jour »: who is working, who is away, who is off.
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
  canEdit: boolean;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { run, refused, flash, isPending } = useActions();
  const [loading, startLoading] = useTransition();
  // `seen`: the day when its editor opened, which its form starts from
  const [editing, setEditing] = useState<{ person: CalendarPerson; date: string; seen: DaySeen | null } | null>(null);
  const [paint, setPaint] = useState<Paint | null>(null);
  /** « Remplir plusieurs jours » is open. */
  const [filling, setFilling] = useState(false);
  const index = useMemo(() => indexCalendar(data), [data]);
  // each chosen day keeps what it showed when chosen: a change arriving live under the
  // selection is then refused at « Appliquer », never painted over unseen
  const [selected, setSelected] = useState<Map<string, CellSeen>>(new Map());
  const strokeAdds = useRef(true);
  const setKey = useMemo(
    () => (key: string, on: boolean) =>
      setSelected((prev) => {
        if (prev.has(key) === on) return prev;
        const next = new Map(prev);
        if (on) {
          const [staffId, date] = key.split(":");
          next.set(key, cellSeen(index, Number(staffId), date));
        } else next.delete(key);
        return next;
      }),
    [index]
  );
  const over = useMemo(() => (key: string) => setKey(key, strokeAdds.current), [setKey]);
  const stroke = useStroke(paint !== null, over);
  const painting: Painting | null = paint
    ? {
        preview: paintLabel(paint),
        short: paint.kind === "hours" ? formatHours(paint.hours) : paint.kind === "usual" ? "Habituel" : paintLabel(paint),
        selected,
        down: (key) => {
          strokeAdds.current = !selected.has(key);
          stroke.current = key;
          setKey(key, strokeAdds.current);
        },
        toggle: (key) => setKey(key, !selected.has(key)),
      }
    : null;

  const service = searchParams.get("service") ?? "ALL";
  const go = (change: { view?: CalendarViewId; date?: string; service?: string }) => {
    const next = new URLSearchParams(searchParams);
    for (const [key, value] of Object.entries(change)) next.set(key, value);
    if (next.get("service") === "ALL") next.delete("service");
    startLoading(() => router.push(`${pathname}?${next.toString()}`, { scroll: false }));
  };
  const step = (direction: 1 | -1) => go({ date: view === "day" ? addDays(date, direction) : view === "week" ? addDays(date, 7 * direction) : addMonths(date, direction) });

  const serviceName = useServices().name;
  const services = useMemo(() => [...new Set(people.map((p) => p.department))].sort((a, b) => serviceName(a).localeCompare(serviceName(b), "fr")), [people, serviceName]);
  const shown = useMemo(() => (service === "ALL" ? people : people.filter((p) => p.department === service)), [people, service]);

  const title = view === "day" ? formatShortDay(date) : view === "week" ? formatSpan(dates[0], dates[6]) : `${MONTH_NAMES[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`;
  const onToday = dates.includes(today) && (view !== "day" || date === today);

  const refreshAfter = (action: () => Promise<{ success: boolean; error?: string; stale?: true }>, done: string) =>
    run(async () => {
      const res = await action();
      if (!res.success) {
        // changed since: the editor's form was built on the old day, so it closes on the latest one
        if (res.stale) setEditing(null);
        return refused(res, res.error || "Impossible d’enregistrer.");
      }
      setEditing(null);
      flash("success", done);
      router.refresh();
    });

  const open = canEdit ? (person: CalendarPerson, day: string) => setEditing({ person, date: day, seen: daySeen(index, person.id, day) }) : undefined;
  const apply = () => {
    if (!paint || selected.size === 0) return;
    const cells = [...selected].map(([key, seen]) => {
      const [staffId, date] = key.split(":");
      return { staffId: Number(staffId), date, seen };
    });
    run(async () => {
      const res = await paintDays(cells, paint);
      if (!res.success) {
        // changed since: the selection hid the days, so it goes and the latest ones show
        if ("stale" in res) setSelected(new Map());
        return refused(res, res.error || "Impossible d’enregistrer.");
      }
      setSelected(new Map());
      const { days, people: count, note } = res.data;
      flash("success", (plural(days, "jour") + " → " + paintLabel(paint) + ". " + (count > 1 ? "Les " + count + " personnes sont prévenues" : "La personne est prévenue") + ", une seule fois. " + note).trim());
      router.refresh();
    });
  };

  return (
    <PageStack>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <PeriodNav title={title} onStep={step} onToday={onToday ? undefined : () => go({ date: today })} />
          {canEdit && view !== "month" && (
            <Button
              variant="outline"
              size="touch"
              aria-expanded={filling}
              onClick={() => {
                setFilling(!filling);
                setPaint(null);
                setSelected(new Map());
              }}
              leftIcon={filling ? undefined : <Paintbrush className="size-4" aria-hidden />}
            >
              {filling ? (
                "Terminé"
              ) : (
                <span>
                  Remplir<span className="max-sm:sr-only"> plusieurs jours</span>
                </span>
              )}
            </Button>
          )}
        </div>
        <TabBar label="Vue" tabs={VIEW_OPTIONS} value={view} onChange={(v) => go({ view: v })} />
        {services.length > 1 && (
          <SelectField
            label="Service"
            value={service}
            onChange={(value) => go({ service: value })}
            options={[{ value: "ALL", label: "Tous les services" }, ...services.map((code) => ({ value: code, label: serviceName(code) }))]}
          />
        )}
        <HotelTimeNote />
      </div>

      {canEdit && filling && view !== "month" && (
        <PaintBar
          paint={paint}
          onPaint={(next) => {
            setPaint(next);
            if (!next) setSelected(new Map());
          }}
          count={selected.size}
          pending={isPending}
          onApply={apply}
          onClearSelection={() => setSelected(new Map())}
        />
      )}

        {/* another period or view on its way: a bar along the top, the current one dims */}
        <div className="relative" aria-busy={loading}>
          {loading && (
            <span className="pointer-events-none absolute inset-x-0 -top-2 z-10 h-0.5 overflow-hidden rounded-full bg-surface-hover" aria-hidden>
              <span className="block h-full w-1/3 animate-[loading-bar_1s_ease-in-out_infinite] bg-brand" />
            </span>
          )}
          <div className={cn("transition-opacity", loading && "pointer-events-none opacity-50")}>
        {shown.length === 0 ? (
          <EmptyState icon={<CalendarDays />} title="Personne à afficher" description="Aucun employé dans ce service." />
        ) : view === "day" ? (
          <DayView people={shown} index={index} date={date} isToday={date === today} now={now} showKind={canEdit} onOpen={open} painting={painting} />
        ) : view === "week" ? (
          <WeekView people={shown} index={index} dates={dates} today={today} now={now} showKind={canEdit} onOpen={open} painting={painting} />
        ) : (
          <MonthView people={shown} index={index} dates={dates} date={date} today={today} single={shown.length === 1} onPick={(day) => go({ view: "day", date: day })} />
        )}
          </div>
        </div>

      {editing && (
        <DayEditorSheet
          key={`${editing.person.id}-${editing.date}`}
          personName={editing.person.full_name}
          date={editing.date}
          day={dayPlan(index, editing.person.id, editing.date)}
          usual={usualHours(index, editing.person.id, weekdayOf(editing.date))}
          pending={isPending}
          onClose={() => setEditing(null)}
          onSave={(input: DayInput) => refreshAfter(() => setDay(editing.person.id, editing.date, input, editing.seen), `${editing.person.full_name}, ${formatDay(editing.date)} : enregistré.`)}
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
        <span className="flex min-w-0 items-center gap-1.5 text-xs text-fg-muted">
          {person.is_supervisor && <ChefBadge />}
          <span className="truncate">{detail ?? jobs.label(person.role)}</span>
        </span>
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

const PART_CLASS: Record<ShiftPart, string> = { morning: "bg-surface-hover text-fg", evening: "bg-warning-subtle text-warning", night: "bg-special-subtle text-special" };

/* ───────────── day ───────────── */

/** Who works that day by start time, then the absent, then those off. */
function DayView({
  people,
  index,
  date,
  isToday,
  now,
  showKind,
  onOpen,
  painting,
}: {
  people: CalendarPerson[];
  index: CalendarIndex;
  date: string;
  isToday: boolean;
  now: string;
  showKind: boolean;
  onOpen?: (person: CalendarPerson, date: string) => void;
  painting: Painting | null;
}) {
  const jobs = useJobs();
  const serviceName = useServices().name;
  const oneService = new Set(people.map((p) => p.department)).size === 1;
  const rows = useMemo(
    () =>
      people
        .map((person) => ({ person, day: dayPlan(index, person.id, date), here: isToday && onShift(index, person.id, date, now) }))
        .sort((a, b) => (a.day.planned?.start ?? "").localeCompare(b.day.planned?.start ?? "") || a.person.full_name.localeCompare(b.person.full_name, "fr")),
    [people, index, date, isToday, now]
  );
  const here = rows.filter((r) => r.here).length;
  const groups = [
    { title: "En poste", rows: rows.filter((r) => !r.day.absence && r.day.planned) },
    { title: "Absents", rows: rows.filter((r) => r.day.absence) },
    { title: "Repos", rows: rows.filter((r) => !r.day.absence && !r.day.planned) },
  ];

  return (
    <div className="flex flex-col gap-6">
      {groups
        .filter((group) => group.rows.length > 0)
        .map((group, i) => (
          <Section key={group.title} title={group.title} count={group.rows.length} action={i === 0 && here > 0 && <Here>{`${here} à ${now}`}</Here>}>
            <Lines>
              {group.rows.map(({ person, day, here }) => {
                const summary = daySummary(day, showKind);
                const key = cellKey(person.id, date);
                const chosen = painting?.selected.has(key) ?? false;
                const body = (
                  <>
                    <Avatar src={avatarSrc({ username: person.username, staffId: person.id })} name={person.full_name} size="md" />
                    <span className="min-w-0 flex-1">
                      <span className="flex min-w-0 items-center gap-2 text-sm font-medium text-fg">
                        <span className="truncate">{person.full_name}</span>
                        {person.is_supervisor && <ChefBadge />}
                      </span>
                      <span className="block truncate text-sm text-fg-muted">{[!oneService && serviceName(person.department), jobs.label(person.role)].filter(Boolean).join(" · ")}</span>
                    </span>
                    <span className="flex shrink-0 flex-col items-end text-sm font-medium tabular-nums">
                      {chosen ? (
                        <span className="text-brand">→ {painting!.short}</span>
                      ) : (
                        summary.tone !== "off" && (
                          <span className={cn("flex items-center gap-2", TONE_CLASS[summary.tone])}>
                            {here && <Here>{null}</Here>}
                            {summary.text}
                          </span>
                        )
                      )}
                      {day.changed && !day.absence && !chosen && <span className="text-xs font-normal text-fg-muted">modifié</span>}
                    </span>
                  </>
                );
                const row = "flex min-h-14 w-full items-center gap-3 px-1 py-2.5 text-left";
                return (
                  <li key={person.id}>
                    {onOpen ? (
                      <button type="button" {...cellProps(painting, key, () => onOpen(person, date))} className={cn(row, "focus-ring rounded-lg transition-colors hover:bg-surface-hover", chosen && "bg-brand-subtle")}>
                        {body}
                      </button>
                    ) : (
                      <div className={row}>{body}</div>
                    )}
                  </li>
                );
              })}
            </Lines>
          </Section>
        ))}
    </div>
  );
}

/** At work right now: a green dot, and in words for screen readers. */
function Here({ children }: { children: ReactNode }) {
  return (
    <span className="flex items-center gap-1.5 text-sm font-normal text-fg-muted">
      <span className="size-2 rounded-full bg-success" aria-hidden />
      <span className="sr-only">en ce moment</span>
      {children}
    </span>
  );
}

/* ───────────── week ───────────── */

/** One day of one person in the week: planned, then worked with the difference. */
function WeekCell({ day, showKind }: { day: DayPlan; showKind: boolean }) {
  const summary = daySummary(day, showKind);
  const short = !day.absence && day.planned ? shortHours(day.planned) : summary.text;
  return (
    <span className="flex flex-col items-center gap-0.5 leading-tight">
      <span
        className={cn(
          "whitespace-nowrap text-[0.8125rem] tabular-nums",
          !day.absence && day.planned ? ["rounded-lg px-2 py-1 font-medium", PART_CLASS[shiftPart(day.planned)]] : TONE_CLASS[summary.tone],
          day.changed && !day.absence && "underline decoration-dotted underline-offset-4"
        )}
      >
        {/* the table's room decides: « 07:00–15:00 », or « 07–15 » */}
        <span className="hidden @4xl:inline">{summary.text.replace(" – ", "–")}</span>
        <span className="@4xl:hidden">{short}</span>
      </span>
      {day.actual && (
        <span className="whitespace-nowrap text-xs tabular-nums text-fg-muted">
          <span className="hidden @4xl:inline">fait {formatHours(day.actual)} </span>
          <span className="font-medium text-fg-secondary">{formatDifference(minutesOf(day.actual), day.absence ? 0 : minutesOf(day.planned))}</span>
        </span>
      )}
    </span>
  );
}

/** The week on a narrow screen: seven day buttons, then the chosen day, by shift. */
function WeekStrip({
  people,
  index,
  dates,
  today,
  now,
  showKind,
  onOpen,
  painting,
}: {
  people: CalendarPerson[];
  index: CalendarIndex;
  dates: string[];
  today: string;
  now: string;
  showKind: boolean;
  onOpen?: (person: CalendarPerson, date: string) => void;
  painting: Painting | null;
}) {
  const [chosen, setChosen] = useState(dates.includes(today) ? today : dates[0]);
  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-7 gap-1" role="tablist" aria-label="Jour de la semaine">
        {dates.map((date) => {
          const on = date === chosen;
          const working = people.filter((p) => {
            const day = dayPlan(index, p.id, date);
            return !day.absence && day.planned;
          }).length;
          const picked = painting ? people.filter((p) => painting.selected.has(cellKey(p.id, date))).length : 0;
          return (
            <button
              key={date}
              type="button"
              role="tab"
              aria-selected={on}
              aria-label={`${formatLongDay(date)} : ${plural(working, "prévu")}${picked ? `, ${picked} choisi${picked > 1 ? "s" : ""}` : ""}`}
              onClick={() => setChosen(date)}
              className={cn(
                "focus-ring relative flex min-h-16 flex-col items-center justify-center gap-0.5 rounded-lg border text-center transition-colors",
                on ? "border-brand bg-brand-subtle" : "border-border hover:bg-surface-hover"
              )}
            >
              <span className={cn("text-xs font-medium uppercase", date === today ? "text-brand" : "text-fg-muted")}>{WEEKDAY_SHORT[weekdayOf(date) - 1].slice(0, 1)}</span>
              <span className={cn("text-base font-semibold tabular-nums", date === today ? "text-brand" : "text-fg")}>{Number(date.slice(8))}</span>
              <span className="text-xs tabular-nums text-fg-muted">{working}</span>
              {picked > 0 && <span className="absolute right-1 top-1 size-2 rounded-full bg-brand" aria-hidden />}
            </button>
          );
        })}
      </div>
      <DayView people={people} index={index} date={chosen} isToday={chosen === today} now={now} showKind={showKind} onOpen={onOpen} painting={painting} />
    </div>
  );
}

/** Under a name in the week: the service, the week's hours, and the difference once worked hours are entered. */
function WeekDetail({ index, person, dates, service }: { index: CalendarIndex; person: CalendarPerson; dates: string[]; service: string }) {
  const sum = totals(index, person.id, dates);
  return (
    <>
      {service} · {formatDuration(sum.planned)}
      {sum.daysEntered > 0 && ` (écart ${formatDifference(sum.worked, sum.plannedWhereWorked)})`}
    </>
  );
}

function WeekView({
  people,
  index,
  dates,
  today,
  now,
  showKind,
  onOpen,
  painting,
}: {
  people: CalendarPerson[];
  index: CalendarIndex;
  dates: string[];
  today: string;
  now: string;
  showKind: boolean;
  onOpen?: (person: CalendarPerson, date: string) => void;
  painting: Painting | null;
}) {
  const serviceName = useServices().name;
  // One person: a list of seven days reads better than a one-row table, on any screen.
  if (people.length === 1) {
    const person = people[0];
    const sum = totals(index, person.id, dates);
    return (
      <div className="flex flex-col gap-3">
        <Lines>
          {dates.map((date) => {
            const day = dayPlan(index, person.id, date);
            const summary = daySummary(day, showKind);
            const key = cellKey(person.id, date);
            const chosen = painting?.selected.has(key) ?? false;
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
                  {chosen && <span className="text-xs font-medium text-brand">→ {painting!.preview}</span>}
                  <span className={cn("text-sm tabular-nums", TONE_CLASS[summary.tone], chosen && "line-through opacity-60")}>{summary.text}</span>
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
                  <button type="button" {...cellProps(painting, key, () => onOpen(person, date))} className={cn("focus-ring flex min-h-14 w-full items-center gap-3 rounded-lg px-1 py-2 text-left transition-colors hover:bg-surface-hover", chosen && "bg-brand-subtle")}>
                    {body}
                  </button>
                ) : (
                  <div className="flex min-h-14 items-center gap-3 px-1 py-2">{body}</div>
                )}
              </li>
            );
          })}
        </Lines>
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

  // Less than 36rem of room (a phone, a tablet beside the menu): the day strip. From
  // 36rem, the table with short hours; from 56rem, the full hours. Both are rendered and
  // the room shows one, so nothing jumps while the page loads.
  return (
    <div className="@container">
      <div className="@xl:hidden">
        <WeekStrip key={dates[0]} people={people} index={index} dates={dates} today={today} now={now} showKind={showKind} onOpen={onOpen} painting={painting} />
      </div>
    <div className="hidden overflow-x-auto @xl:block">
      <table className="w-full min-w-[36rem] border-collapse text-sm @4xl:min-w-[56rem]">
        <thead>
          <tr className="border-b border-border text-sm text-fg-muted">
            <th scope="col" className="sticky left-0 z-10 w-40 bg-bg @4xl:w-auto">
              <span className="sr-only">Employé</span>
            </th>
            {dates.map((date) => (
              <th key={date} scope="col" className={cn("px-1 py-2 text-center font-normal", date === today && "font-medium text-fg")}>
                {WEEKDAY_SHORT[weekdayOf(date) - 1]} {Number(date.slice(8))}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {people.map((person) => (
            <tr key={person.id} className="border-b border-border">
              <th scope="row" className="sticky left-0 z-10 max-w-40 bg-bg py-2.5 pl-1 pr-3 text-left font-normal @4xl:max-w-52">
                <Person person={person} detail={<WeekDetail index={index} person={person} dates={dates} service={serviceName(person.department)} />} />
              </th>
              {dates.map((date) => {
                const day = dayPlan(index, person.id, date);
                const key = cellKey(person.id, date);
                const chosen = painting?.selected.has(key) ?? false;
                return (
                  <td key={date} className={cn("px-0.5 py-1.5 text-center", date === today && "bg-surface-hover/50")}>
                    {onOpen ? (
                      <button
                        type="button"
                        {...cellProps(painting, key, () => onOpen(person, date))}
                        aria-label={person.full_name + ", " + formatLongDay(date) + " : " + daySummary(day, showKind).text + ". " + (painting ? (chosen ? "Choisi" : "Choisir") : "Modifier")}
                        className={cn("focus-ring min-h-10 w-full rounded-md py-1 transition-colors hover:bg-surface-hover", chosen && "bg-brand-subtle ring-2 ring-brand")}
                      >
                        {chosen ? <span className="text-sm tabular-nums text-fg">{painting!.short}</span> : <WeekCell day={day} showKind={showKind} />}
                      </button>
                    ) : (
                      <WeekCell day={day} showKind={showKind} />
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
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
                "border-border",
                !day.startsWith(month) && "opacity-45"
              )}
            >
              <span className={cn("grid size-6 place-items-center rounded-full text-xs font-semibold tabular-nums", day === today ? "bg-brand text-brand-foreground" : "text-fg")}>{Number(day.slice(8))}</span>
              {own ? (
                <span className={cn("text-xs leading-tight tabular-nums", TONE_CLASS[daySummary(own, false).tone])}>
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
                  <span className="text-xs leading-tight tabular-nums text-fg-secondary">
                    {working}
                    <span className="hidden sm:inline"> en poste</span>
                  </span>
                  {away > 0 && (
                    <span className="text-xs leading-tight tabular-nums text-warning">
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
