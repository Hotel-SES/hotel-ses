"use client";

import { HotelTimeNote } from "@/components/app/HotelTimeNote";
import { useEffect, useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, CalendarOff, ChevronLeft, ChevronRight, Clock, UserCheck } from "lucide-react";
import type { CalendarPerson, CalendarScope } from "@/lib/server/calendar";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { SelectField } from "@/components/features/Filters";
import { Segmented } from "@/components/features/Forms";
import { Kpi, KpiGrid } from "@/components/features/Kpi";
import { EmptyState, PageStack, Panel } from "@/components/features/Panel";
import { ChefBadge, ToneBadge } from "@/components/features/StatusBadges";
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
  SHIFT_PRESETS,
  paintLabel,
} from "@/lib/calendar";
import { plural } from "@/lib/format";
import { formatDifference, formatDuration, parseTime } from "@/lib/hours";
import { AvatarStack } from "@/components/ui/avatar-stack";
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

const VIEW_OPTIONS: { value: CalendarViewId; label: string }[] = [
  { value: "day", label: "Jour" },
  { value: "week", label: "Semaine" },
  { value: "month", label: "Mois" },
];

const SCOPE_TEXT: Record<CalendarScope, string> = {
  hotel: "Tous les services",
  service: "Votre service",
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
  const { run, refused, flash, isPending } = useActions();
  const [loading, startLoading] = useTransition();
  // `seen`: the day when its editor opened, which its form starts from
  const [editing, setEditing] = useState<{ person: CalendarPerson; date: string; seen: DaySeen | null } | null>(null);
  const [paint, setPaint] = useState<Paint | null>(null);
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

  const title =
    view === "day"
      ? formatLongDay(date)
      : view === "week"
        ? `Semaine du ${formatDay(dates[0])} au ${formatDay(dates[6])}`
        : `${MONTH_NAMES[Number(date.slice(5, 7)) - 1]} ${date.slice(0, 4)}`;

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
      <Panel
        title={<span className="first-letter:uppercase">{title}</span>}
        description={
          <>
            {`${SCOPE_TEXT[scope]} · ${plural(shown.length, "personne")}`}
            <HotelTimeNote inline />
          </>
        }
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
              options={[{ value: "ALL", label: "Tous les services" }, ...services.map((code) => ({ value: code, label: serviceName(code) }))]}
            />
          )}
        </div>

        {canEdit && view !== "month" && (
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
  painting,
  compact = false,
}: {
  people: CalendarPerson[];
  index: CalendarIndex;
  date: string;
  isToday: boolean;
  now: string;
  showKind: boolean;
  onOpen?: (person: CalendarPerson, date: string) => void;
  painting: Painting | null;
  /** Inside the week's day strip: one line of counts instead of the tiles. */
  compact?: boolean;
}) {
  const serviceName = useServices().name;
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
  // Several services: one block per service. One service (a chef, or a filter): one block
  // per shift (« Matin 07:00 – 15:00 · 4 »), then the absent and those off, folded.
  const groups = useMemo((): DayGroup<(typeof rows)[number]>[] => {
    const single = new Set(people.map((p) => p.department)).size === 1;
    const map = new Map<string, DayGroup<(typeof rows)[number]>>();
    type Row = (typeof rows)[number];
    const put = (key: string, title: (group: Row[]) => string, row: Row, order: string, folded = false) => {
      const group = map.get(key) ?? { key, title: "", rows: [], order, folded };
      group.rows.push(row);
      group.title = title(group.rows);
      map.set(key, group);
    };
    for (const row of rows) {
      if (!single) {
        const code = row.person.department;
        put(code, (g) => `${serviceName(code)} · ${plural(g.filter((r) => r.working).length, "prévu")}`, row, serviceName(code));
      } else if (row.day.absence) put("away", (g) => `Absents · ${g.length}`, row, "2", true);
      else if (!row.day.planned) put("off", (g) => `Repos · ${g.length}`, row, "3", true);
      else {
        const hours = row.day.planned;
        const preset = SHIFT_PRESETS.find((p) => p.start === hours.start && p.end === hours.end);
        const key = `${hours.start}-${hours.end}`;
        put(key, (g) => `${preset ? `${preset.label} ` : ""}${formatHours(hours)} · ${g.length}`, row, "1" + hours.start + hours.end);
      }
    }
    return [...map.values()].sort((a, b) => a.order.localeCompare(b.order, "fr"));
  }, [rows, people, serviceName]);
  const offCount = people.length - working.length - away.length;
  const hereCount = rows.filter((r) => r.here).length;

  return (
    <div className="flex flex-col gap-5">
      {people.length > 1 && compact && (
        <p className="text-sm text-fg-secondary">
          <strong className="font-semibold text-fg">{plural(working.length, "prévu")}</strong>
          {isToday && ` · ${hereCount} en poste à ${now}`}
          {away.length > 0 && <span className="text-warning"> · {plural(away.length, "absent")}</span>}
          {` · ${offCount} en repos`}
        </p>
      )}
      {people.length > 1 && !compact && (
        <KpiGrid>
          {isToday && (
            <Kpi
              label="En poste maintenant"
              value={hereCount}
              hint={
                <span className="flex items-center gap-2">
                  À {now}
                  <AvatarStack people={rows.filter((r) => r.here).map((r) => r.person)} label="En poste" />
                </span>
              }
              tone="success"
              icon={<UserCheck />}
            />
          )}
          <Kpi label="Prévus ce jour" value={working.length} hint={`Sur ${plural(people.length, "personne")}`} tone="info" icon={<Clock />} />
          <Kpi label="Absents" value={away.length} hint="Congé, maladie ou autre" tone={away.length ? "warning" : "neutral"} icon={<CalendarOff />} />
          <Kpi label="En repos" value={offCount} hint="Rien de prévu ce jour" tone="neutral" icon={<CalendarDays />} />
        </KpiGrid>
      )}
      {groups.map((group) => (
        <DaySection key={group.key} title={people.length > 1 ? group.title : null} folded={group.folded && people.length > 1}>
          <ul className="flex flex-col divide-y divide-border-subtle rounded-lg border border-border">
            {group.rows.map(({ person, day, here }) => {
              const summary = daySummary(day, showKind);
              const key = cellKey(person.id, date);
              const chosen = painting?.selected.has(key) ?? false;
              const body = (
                <>
                  <span className="flex min-w-0 flex-1 items-center gap-3">
                    <Person person={person} />
                  </span>
                  {chosen && !compact && <span className="text-xs font-medium text-brand">→ {painting!.preview}</span>}
                  {/* in the week's strip: the hours on the name's line, no day bar; a chosen day shows its new value there */}
                  <span className={cn("flex flex-col gap-1.5", compact ? "w-auto shrink-0 items-end" : "w-full sm:w-64")}>
                    <span className="flex items-center justify-between gap-2 text-sm">
                      {chosen && compact ? (
                        <span className="font-medium tabular-nums text-brand">→ {painting!.short}</span>
                      ) : (
                        <span className={cn("tabular-nums", TONE_CLASS[summary.tone])}>
                          {summary.text}
                          {day.changed && !day.absence && <span className="ml-1.5 text-xs text-fg-muted">(modifié)</span>}
                        </span>
                      )}
                      {here && (
                        <ToneBadge tone="success">En poste</ToneBadge>
                      )}
                    </span>
                    {!compact && <DayBar index={index} staffId={person.id} date={date} nowMinute={nowMinute} />}
                  </span>
                </>
              );
              return (
                <li key={person.id}>
                  {onOpen ? (
                    <button type="button" {...cellProps(painting, key, () => onOpen(person, date))} className={cn("focus-ring flex w-full flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5 text-left transition-colors hover:bg-surface-hover", chosen && "bg-brand-subtle")}>
                      {body}
                    </button>
                  ) : (
                    <div className="flex flex-wrap items-center gap-x-4 gap-y-2 px-3 py-2.5">{body}</div>
                  )}
                </li>
              );
            })}
          </ul>
        </DaySection>
      ))}
    </div>
  );
}

interface DayGroup<Row> {
  key: string;
  title: string;
  rows: Row[];
  /** Sort key: shifts by their hours ("1HH:MMHH:MM"), then the absent ("2"), then those off ("3"). */
  order: string;
  /** Not working that day: shown folded, opened on demand. */
  folded: boolean;
}

/** A block of the day: a heading, open; or folded behind its heading (the absent, those off). */
function DaySection({ title, folded, children }: { title: string | null; folded: boolean; children: ReactNode }) {
  if (!title) return <section>{children}</section>;
  if (folded)
    return (
      <details className="group">
        <summary className="focus-ring mb-2 flex w-fit cursor-pointer list-none items-center gap-1.5 rounded text-xs font-semibold uppercase tracking-wide text-fg-muted hover:text-fg [&::-webkit-details-marker]:hidden">
          <ChevronRight className="size-3.5 transition-transform group-open:rotate-90" aria-hidden />
          {title}
        </summary>
        {children}
      </details>
    );
  return (
    <section aria-label={title}>
      <h3 className="mb-2 text-xs font-semibold uppercase tracking-wide text-fg-muted">{title}</h3>
      {children}
    </section>
  );
}

/* ───────────── week ───────────── */

/** One day of one person in the week: planned, then worked with the difference. */
function WeekCell({ day, showKind }: { day: DayPlan; showKind: boolean }) {
  const summary = daySummary(day, showKind);
  const short = !day.absence && day.planned ? shortHours(day.planned) : summary.text;
  return (
    <span className="flex flex-col items-center gap-0.5 leading-tight">
      <span className={cn("whitespace-nowrap text-xs tabular-nums", TONE_CLASS[summary.tone], day.changed && !day.absence && "underline decoration-dotted underline-offset-2")}>
        {/* the table's room decides: « 07:00 – 15:00 », or « 07–15 » */}
        <span className="hidden @4xl:inline">{summary.text}</span>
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

/** « 07–15 », « 07:30–16 »: hours as short as they can be read. */
function shortHours(hours: { start: string; end: string }): string {
  const cut = (t: string) => (t.endsWith(":00") ? t.slice(0, 2) : t);
  return `${cut(hours.start)}–${cut(hours.end)}`;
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
      <DayView people={people} index={index} date={chosen} isToday={chosen === today} now={now} showKind={showKind} onOpen={onOpen} painting={painting} compact />
    </div>
  );
}

function WeekTotal({ index, staffId, dates }: { index: CalendarIndex; staffId: number; dates: string[] }) {
  const sum = totals(index, staffId, dates);
  return (
    <span className="flex flex-col items-end leading-tight">
      <span className="text-sm font-medium tabular-nums text-fg">{formatDuration(sum.planned)}</span>
      {sum.daysEntered > 0 && <span className="text-xs tabular-nums text-fg-muted">écart {formatDifference(sum.worked, sum.plannedWhereWorked)}</span>}
    </span>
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
                  <button type="button" {...cellProps(painting, key, () => onOpen(person, date))} className={cn("focus-ring flex min-h-14 w-full items-center gap-3 px-3 py-2 text-left transition-colors hover:bg-surface-hover", chosen && "bg-brand-subtle")}>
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

  // Less than 36rem of room (a phone, a tablet beside the menu): the day strip. From
  // 36rem, the table with short hours; from 56rem, the full hours. Both are rendered and
  // the room shows one, so nothing jumps while the page loads.
  return (
    <div className="@container">
      <div className="@xl:hidden">
        <WeekStrip key={dates[0]} people={people} index={index} dates={dates} today={today} now={now} showKind={showKind} onOpen={onOpen} painting={painting} />
      </div>
    <div className="-mx-4 hidden overflow-x-auto @xl:block md:-mx-5">
      <table className="w-full min-w-[36rem] border-collapse text-sm @4xl:min-w-[56rem]">
        <thead>
          <tr className="border-b border-border text-xs text-fg-muted">
            <th scope="col" className="sticky left-0 z-10 w-36 bg-surface px-4 py-2 text-left font-medium @4xl:w-auto md:px-5">
              Employé
            </th>
            {dates.map((date) => (
              <th key={date} scope="col" className={cn("px-1 py-2 text-center font-medium", date === today && "text-brand")}>
                {WEEKDAY_SHORT[weekdayOf(date) - 1]} {Number(date.slice(8))}
              </th>
            ))}
            <th scope="col" className="px-2 py-2 text-right font-medium @4xl:px-4 md:@4xl:px-5">
              Semaine
            </th>
          </tr>
        </thead>
        <tbody>
          {people.map((person) => (
            <tr key={person.id} className="border-b border-border-subtle last:border-b-0">
              <th scope="row" className="sticky left-0 z-10 max-w-36 bg-surface px-4 py-2 text-left font-normal @4xl:max-w-48 md:px-5">
                <Person person={person} />
              </th>
              {dates.map((date) => {
                const day = dayPlan(index, person.id, date);
                const key = cellKey(person.id, date);
                const chosen = painting?.selected.has(key) ?? false;
                return (
                  <td key={date} className={cn("px-1 py-1.5 text-center", date === today && "bg-brand-subtle/40")}>
                    {onOpen ? (
                      <button
                        type="button"
                        {...cellProps(painting, key, () => onOpen(person, date))}
                        aria-label={person.full_name + ", " + formatLongDay(date) + " : " + daySummary(day, showKind).text + ". " + (painting ? (chosen ? "Choisi" : "Choisir") : "Modifier")}
                        className={cn("focus-ring min-h-10 w-full rounded-md px-1 py-1 transition-colors hover:bg-surface-hover", chosen && "bg-brand-subtle ring-2 ring-brand")}
                      >
                        {chosen ? <span className="text-sm tabular-nums text-fg">{painting!.short}</span> : <WeekCell day={day} showKind={showKind} />}
                      </button>
                    ) : (
                      <WeekCell day={day} showKind={showKind} />
                    )}
                  </td>
                );
              })}
              <td className="px-2 py-2 @4xl:px-4 md:@4xl:px-5">
                <WeekTotal index={index} staffId={person.id} dates={dates} />
              </td>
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
                day === today ? "border-brand" : "border-border",
                !day.startsWith(month) && "opacity-45"
              )}
            >
              <span className={cn("text-xs font-semibold tabular-nums", day === today ? "text-brand" : "text-fg")}>{Number(day.slice(8))}</span>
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
