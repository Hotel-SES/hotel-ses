"use client";

import { memo, useId, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarDays, Clock, Copy, Moon, Save, UserX } from "lucide-react";
import type { Staff } from "@/utils/roomsData";
import { ResponsiveSheet, SheetActions } from "@/components/app/ResponsiveSheet";
import { ChefBadge } from "@/components/features/StatusBadges";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { DataTable, ROW_ICON_BUTTON, type DataTableColumn } from "@/components/ui/data-table";
import { FilterBar, SearchInput, SelectField } from "@/components/features/Filters";
import { Kpi, KpiGrid } from "@/components/features/Kpi";
import { EmptyState, Panel } from "@/components/features/Panel";
import { useActions, useSyncedState } from "@/hooks/useActions";
import { useUrlFilters } from "@/hooks/useUrlFilters";
import { avatarSrc } from "@/lib/avatar";
import { WEEKDAY_NAMES, WEEKDAY_SHORT, formatHours, indexCalendar, minutesOf, usualHours, usualWeekMinutes, type CalendarIndex, type Hours, type UsualDay } from "@/lib/calendar";
import { plural } from "@/lib/format";
import { formatDuration } from "@/lib/hours";
import { cn } from "@/lib/utils";
import { copyUsualWeek, setUsualHours, type UsualSeen } from "@/app/schedule-actions";
import { HoursFields } from "./HoursFields";
import { useJobs } from "@/components/app/HotelLists";

const HOURS_FILTERS = { q: "", service: "ALL" };
const WEEKDAYS = [1, 2, 3, 4, 5, 6, 7];
const NO_DATED_ROWS = { entries: [], absences: [] };

/** Someone's whole usual week as shown: the sheet can apply to any of its days (app/schedule-actions.ts). */
const weekSeen = (index: CalendarIndex, staffId: number): UsualSeen[] => WEEKDAYS.map((weekday) => ({ weekday, hours: usualHours(index, staffId, weekday) }));

/**
 * HR « Horaires »: each employee's usual week, with exact hours per day. A cell opens
 * its editor (start, end, or a day off, and the other days to apply it to); a week can
 * be copied to colleagues. A particular date (other hours, hours worked, an absence)
 * is set in the planning (/planning).
 */
export const HoursView = memo(function HoursView({
  staff,
  usual: serverUsual,
  departmentOptions,
}: {
  staff: readonly Staff[];
  usual: UsualDay[];
  departmentOptions: readonly { value: string; label: string }[];
}) {
  const jobs = useJobs();
  const router = useRouter();
  const { run, refused, flash, isPending } = useActions();
  const [usual, setUsual] = useSyncedState(serverUsual);
  const [filters, setFilters] = useUrlFilters(HOURS_FILTERS);
  // what the screen showed when a sheet opened: the save applies only where it still holds
  const [editing, setEditing] = useState<{ person: Staff; weekday: number; seen: UsualSeen[] } | null>(null);
  const [copying, setCopying] = useState<{ person: Staff; seen: UsualDay[] } | null>(null);

  const index = useMemo(() => indexCalendar({ usual, ...NO_DATED_ROWS }), [usual]);
  const rows = useMemo(() => {
    const q = filters.q.trim().toLowerCase();
    return staff.filter(
      (s) => (filters.service === "ALL" || s.department === filters.service) && (!q || s.full_name.toLowerCase().includes(q) || jobs.label(s.role).toLowerCase().includes(q))
    );
  }, [staff, filters.service, filters.q, jobs]);

  const summary = useMemo(() => {
    const known = new Set(staff.map((s) => s.id));
    const mine = usual.filter((u) => known.has(u.staff_id));
    return {
      minutes: staff.reduce((sum, s) => sum + usualWeekMinutes(index, s.id), 0),
      without: staff.filter((s) => !mine.some((u) => u.staff_id === s.id)).length,
      nights: mine.filter((u) => u.end_time < u.start_time).length,
    };
  }, [staff, usual, index]);

  const save = (person: Staff, weekdays: number[], hours: Hours | null, seen: UsualSeen[]) =>
    run(async () => {
      const res = await setUsualHours(person.id, weekdays, hours, seen);
      if (!res.success) {
        // changed since: the sheet was built on old hours, so it closes on the latest ones
        if ("stale" in res) setEditing(null);
        return refused(res, res.error || "Impossible d’enregistrer les horaires.");
      }
      const saved = res.data.weekdays;
      if (res.data.skipped) router.refresh(); // show what the other days are now
      setUsual((prev) => [
        ...prev.filter((u) => !(u.staff_id === person.id && saved.includes(u.weekday))),
        ...(hours ? saved.map((weekday) => ({ staff_id: person.id, weekday, start_time: hours.start, end_time: hours.end })) : []),
      ]);
      setEditing(null);
      const days = saved.length === 7 ? "toute la semaine" : saved.map((d) => WEEKDAY_NAMES[d - 1].toLowerCase()).join(", ");
      flash("success", `${person.full_name}, ${days} : ${hours ? formatHours(hours) : "repos"}. ${res.data.note}`.trim());
    });

  const copy = (from: Staff, toIds: number[], seen: UsualDay[]) =>
    run(async () => {
      const res = await copyUsualWeek(from.id, toIds, seen);
      if (!res.success) {
        if ("stale" in res) setCopying(null);
        return refused(res, res.error || "Impossible de copier la semaine.");
      }
      const copied = res.data.copied;
      if (res.data.skipped) router.refresh(); // show the weeks left as they were
      // the week shown is the one copied: the server refuses otherwise
      const week = seen.filter((u) => u.staff_id === from.id);
      setUsual((prev) => [...prev.filter((u) => !copied.includes(u.staff_id)), ...copied.flatMap((staff_id) => week.map((day) => ({ ...day, staff_id })))]);
      setCopying(null);
      flash("success", `La semaine de ${from.full_name} a été copiée pour ${plural(copied.length, "employé")}. ${res.data.note}`.trim());
    });

  const columns = useMemo<DataTableColumn<Staff>[]>(
    () => [
      {
        key: "full_name",
        header: "Employé",
        primary: true,
        minWidth: 11,
        grow: 1.5,
        cell: (m) => (
          <span className="flex min-w-0 items-center gap-2.5">
            <Avatar src={avatarSrc({ username: m.username, staffId: m.id })} name={m.full_name} />
            <span className="min-w-0">
              <span className="block truncate font-medium text-fg">{m.full_name}</span>
              <span className="flex min-w-0 items-center gap-1.5 text-xs font-normal text-fg-muted">
                {m.is_supervisor && <ChefBadge />}
                <span className="truncate">{jobs.label(m.role)}</span>
              </span>
            </span>
          </span>
        ),
      },
      ...WEEKDAYS.map<DataTableColumn<Staff>>((weekday) => ({
        key: `d${weekday}`,
        header: WEEKDAY_SHORT[weekday - 1],
        sortable: false,
        minWidth: 6.25,
        accessor: (m) => {
          const hours = usualHours(index, m.id, weekday);
          return hours ? formatHours(hours) : "Repos";
        },
        cell: (m) => {
          const hours = usualHours(index, m.id, weekday);
          return (
            <button
              type="button"
              onClick={() => setEditing({ person: m, weekday, seen: weekSeen(index, m.id) })}
              aria-label={`${m.full_name}, ${WEEKDAY_NAMES[weekday - 1]} : ${hours ? formatHours(hours) : "repos"}. Modifier`}
              className={cn(
                "focus-ring min-h-9 w-full rounded-md border px-1.5 text-center text-xs tabular-nums transition-colors hover:border-border-strong hover:bg-surface-hover",
                hours ? "border-border text-fg" : "border-transparent text-fg-subtle"
              )}
            >
              {hours ? (
                <>
                  {hours.start}
                  <span className="text-fg-muted"> – </span>
                  {hours.end}
                </>
              ) : (
                "Repos"
              )}
            </button>
          );
        },
      })),
      {
        key: "total",
        header: "Semaine",
        align: "right",
        minWidth: 5.5,
        accessor: (m) => usualWeekMinutes(index, m.id),
        cell: (m) => <span className="whitespace-nowrap font-medium tabular-nums text-fg">{formatDuration(usualWeekMinutes(index, m.id))}</span>,
      },
      {
        key: "actions",
        header: "",
        sortable: false,
        align: "right",
        minWidth: 3.5,
        mobileLabel: "",
        accessor: () => "",
        cell: (m) => (
          <Button variant="ghost" size={ROW_ICON_BUTTON} title={`Copier la semaine de ${m.full_name} vers d’autres employés`} aria-label={`Copier la semaine de ${m.full_name} vers d’autres employés`} onClick={() => setCopying({ person: m, seen: usual })} disabled={isPending}>
            <Copy className="size-3.5" aria-hidden />
          </Button>
        ),
      },
    ],
    [index, isPending, jobs, usual]
  );

  return (
    <>
      <KpiGrid>
        <Kpi label="Heures par semaine" value={formatDuration(summary.minutes)} hint={`Pour ${plural(staff.length, "employé")}`} tone="info" icon={<Clock />} />
        <Kpi label="Sans horaires" value={summary.without} hint="Employés sans aucun jour saisi" tone={summary.without ? "warning" : "neutral"} icon={<UserX />} />
        <Kpi label="Nuits" value={summary.nights} hint="Services qui finissent le lendemain" tone="special" icon={<Moon />} />
        <Kpi label="Jours travaillés" value={usual.length} hint="Sur la semaine, tous employés" tone="neutral" icon={<CalendarDays />} />
      </KpiGrid>

      <Panel
        title="Semaine type"
        description="Les horaires habituels de chacun, jour par jour. Pour un jour précis (autre horaire, heures réellement faites, absence), ouvrez l’emploi du temps."
        icon={<CalendarDays />}
        actions={
          <ButtonLink href="/planning" variant="outline" size="touch" leftIcon={<CalendarDays className="size-4" aria-hidden />}>
            Planning
          </ButtonLink>
        }
      >
        <FilterBar className="mb-4">
          <SearchInput label="Rechercher un employé par nom ou poste" placeholder="Rechercher un employé" value={filters.q} onChange={(q) => setFilters({ q })} />
          <SelectField label="Service" value={filters.service} onChange={(service) => setFilters({ service })} options={departmentOptions} />
        </FilterBar>
        <DataTable<Staff>
          rows={rows}
          columns={columns}
          getRowLabel={(m) => `${m.full_name}, ${jobs.label(m.role)}`}
          selectable={false}
          searchable={false}
          maxHeight={null}
          defaultSort={{ key: "full_name", dir: "asc" }}
          pageSize={25}
          density="compact"
          emptyState={<EmptyState icon={<CalendarDays />} title={filters.q ? "Aucun employé ne correspond à la recherche" : "Aucun employé dans ce service"} />}
          ariaLabel="Semaine type"
        />
      </Panel>

      {editing && (
        <HoursSheet
          key={`${editing.person.id}-${editing.weekday}`}
          person={editing.person}
          weekday={editing.weekday}
          hours={usualHours(index, editing.person.id, editing.weekday)}
          pending={isPending}
          onClose={() => setEditing(null)}
          onSave={(weekdays, hours) => save(editing.person, weekdays, hours, editing.seen)}
        />
      )}
      {copying && (
        <CopyWeekSheet
          key={copying.person.id}
          from={copying.person}
          weekMinutes={usualWeekMinutes(index, copying.person.id)}
          staff={staff}
          pending={isPending}
          onClose={() => setCopying(null)}
          onCopy={(ids) => copy(copying.person, ids, copying.seen)}
        />
      )}
    </>
  );
});

/** One day of someone's usual week: hours or a day off, applied to the days ticked. */
function HoursSheet({
  person,
  weekday,
  hours,
  pending,
  onClose,
  onSave,
}: {
  person: Staff;
  weekday: number;
  hours: Hours | null;
  pending: boolean;
  onClose: () => void;
  onSave: (weekdays: number[], hours: Hours | null) => void;
}) {
  const id = useId();
  const [dayOff, setDayOff] = useState(hours === null);
  const [start, setStart] = useState(hours?.start ?? "07:00");
  const [end, setEnd] = useState(hours?.end ?? "15:00");
  const [days, setDays] = useState<number[]>([weekday]);
  const valid = dayOff || minutesOf({ start, end }) > 0;
  const toggle = (day: number) => setDays((prev) => (prev.includes(day) ? prev.filter((d) => d !== day) : [...prev, day].sort()));

  return (
    <ResponsiveSheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={`${person.full_name} · ${WEEKDAY_NAMES[weekday - 1]}`}
      description="Horaire habituel de ce jour, chaque semaine."
      footer={
        <SheetActions onCancel={onClose}>
          <Button
            type="submit"
            form={`${id}-form`}
            variant="primary"
            isLoading={pending}
            loadingText="Enregistrement"
            disabled={!valid || days.length === 0}
            leftIcon={<Save className="size-4" aria-hidden />}
            className="justify-center"
          >
            Enregistrer
          </Button>
        </SheetActions>
      }
    >
      <form
        id={`${id}-form`}
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid && days.length) onSave(days, dayOff ? null : { start, end });
        }}
      >
        <label htmlFor={`${id}-off`} className="flex cursor-pointer items-center gap-3 rounded-lg border border-border p-3">
          <input id={`${id}-off`} type="checkbox" checked={dayOff} onChange={(e) => setDayOff(e.target.checked)} className="focus-ring size-5 shrink-0 rounded border-border-strong accent-brand" />
          <span className="text-sm font-medium text-fg">Jour de repos</span>
        </label>
        <HoursFields
          id={id}
          start={start}
          end={end}
          disabled={dayOff}
          onChange={(s, e) => {
            setStart(s);
            setEnd(e);
          }}
        />
        <fieldset>
          <legend className="text-sm font-medium text-fg-secondary">Appliquer à</legend>
          <div className="mt-2 grid grid-cols-7 gap-1">
            {WEEKDAYS.map((day) => (
              <button
                key={day}
                type="button"
                aria-pressed={days.includes(day)}
                aria-label={WEEKDAY_NAMES[day - 1]}
                onClick={() => toggle(day)}
                className={cn(
                  "focus-ring min-h-11 rounded-lg border text-xs font-medium transition-colors",
                  days.includes(day) ? "border-brand bg-brand-subtle text-fg" : "border-border text-fg-muted hover:bg-surface-hover"
                )}
              >
                {WEEKDAY_SHORT[day - 1]}
              </button>
            ))}
          </div>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setDays([1, 2, 3, 4, 5])}>
              Lundi à vendredi
            </Button>
            <Button type="button" variant="ghost" size="sm" onClick={() => setDays(WEEKDAYS)}>
              Toute la semaine
            </Button>
          </div>
        </fieldset>
      </form>
    </ResponsiveSheet>
  );
}

/** Copies one employee's usual week onto the colleagues ticked (same service first). */
function CopyWeekSheet({
  from,
  weekMinutes,
  staff,
  pending,
  onClose,
  onCopy,
}: {
  from: Staff;
  weekMinutes: number;
  staff: readonly Staff[];
  pending: boolean;
  onClose: () => void;
  onCopy: (staffIds: number[]) => void;
}) {
  const jobs = useJobs();
  const [chosen, setChosen] = useState<number[]>([]);
  const others = useMemo(
    () =>
      staff
        .filter((s) => s.id !== from.id)
        .sort((a, b) => Number(b.department === from.department) - Number(a.department === from.department) || a.full_name.localeCompare(b.full_name, "fr")),
    [staff, from]
  );
  const toggle = (staffId: number) => setChosen((prev) => (prev.includes(staffId) ? prev.filter((x) => x !== staffId) : [...prev, staffId]));

  return (
    <ResponsiveSheet
      open
      onOpenChange={(open) => !open && onClose()}
      title={`Copier la semaine de ${from.full_name}`}
      description={`${formatDuration(weekMinutes)} par semaine. La semaine type des employés cochés sera remplacée.`}
      footer={
        <SheetActions onCancel={onClose}>
          <Button variant="primary" isLoading={pending} loadingText="Copie" disabled={chosen.length === 0} onClick={() => onCopy(chosen)} leftIcon={<Copy className="size-4" aria-hidden />} className="justify-center">
            Copier pour {plural(chosen.length, "employé")}
          </Button>
        </SheetActions>
      }
    >
      <ul className="flex flex-col gap-1">
        {others.map((s) => (
          <li key={s.id}>
            <label className="flex min-h-12 cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-surface-hover">
              <input type="checkbox" checked={chosen.includes(s.id)} onChange={() => toggle(s.id)} className="focus-ring size-5 shrink-0 rounded border-border-strong accent-brand" />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-fg">{s.full_name}</span>
                <span className="block truncate text-xs text-fg-muted">{jobs.label(s.role)}</span>
              </span>
            </label>
          </li>
        ))}
      </ul>
    </ResponsiveSheet>
  );
}
