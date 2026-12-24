"use client";

import { useCallback, useMemo, useState, useTransition, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { BedDouble, Building2, CalendarClock, ChartColumn, CheckCircle2, ClipboardList, Clock, Inbox, Timer, UserCheck, Users } from "lucide-react";
import type { Department, HotelRoom, Reclamation, Staff } from "@/utils/roomsData";
import { RankedBreakdown, type Series } from "@/components/features/charts/Breakdown";
import { ColumnChart } from "@/components/features/charts/ColumnChart";
import { HourHeatmap } from "@/components/features/charts/HourHeatmap";
import { SelectField } from "@/components/features/Filters";
import { AnalyticsView } from "@/components/features/gm/AnalyticsView";
import { ProblemsReport } from "@/components/features/ProblemsReport";
import { headcountByDepartment } from "@/components/features/hr/staff";
import { ServiceTeams } from "@/components/features/hr/ServiceTeams";
import { Field, Segmented, TextInput } from "@/components/features/Forms";
import { Kpi, KpiGrid } from "@/components/features/Kpi";
import { EmptyState, PageStack, Panel } from "@/components/features/Panel";
import { AnalyticsReport } from "@/components/features/AnalyticsReport";
import { ExportPdfButton, usePrintReport } from "@/components/features/PrintReport";
import { ExportExcelButton } from "@/components/features/ExportExcelButton";
import { useProblems } from "@/components/app/HotelLists";
import { requestsWorkbook } from "@/lib/requests-workbook";
import {
  PERIOD_OPTIONS,
  byDepartment,
  change,
  formatDuration,
  hotelDay,
  occupancyByDay,
  receivedByDay,
  receivedByHour,
  receivedByWeekdayHour,
  resolvePeriod,
  summarize,
  type PeriodId,
  type StayFacts,
} from "@/lib/analytics";
import { MONTH_NAMES, WEEKDAY_NAMES, addDays, formatDay, weekdayOf } from "@/lib/calendar";
import { can } from "@/lib/permissions";
import { useRights } from "@/components/app/RightsProvider";
import { departmentLabel, percent, plural } from "@/lib/format";
import { cn } from "@/lib/utils";
import { APP_NAME } from "@/lib/brand";

const HEADCOUNT_SERIES: Series[] = [
  { key: "onShift", label: "En service", color: "var(--success)" },
  { key: "offShift", label: "Hors service", color: "var(--text-muted)" },
];

const longDay = (day: string) => `${WEEKDAY_NAMES[weekdayOf(day) - 1]} ${Number(day.slice(8))} ${MONTH_NAMES[Number(day.slice(5, 7)) - 1]}`;
const count = (n: number) => String(n);

/**
 * Analytics over a period: what happened, and how it compares with the period just
 * before. Requests, departments, hours and the problems reported (« Autre » by name)
 * for everyone who has the page; occupancy
 * and room trends for management; the current headcount for HR. Right now is the
 * dashboard. The period is in the address, so a view can be shared. « Exporter en PDF »
 * prints the period's official report instead of the screen (components/features/AnalyticsReport.tsx);
 * « Exporter en Excel » gives its requests as a workbook (lib/requests-workbook.ts).
 */
export function AnalyticsClient({
  exportedBy,
  today,
  rooms,
  tickets,
  staff,
  departments,
  stays,
}: {
  /** Who is signed in, for the report: « Mohamed Ben Ali, Direction ». */
  exportedBy: string;
  today: string;
  rooms: HotelRoom[];
  tickets: Reclamation[];
  staff: Staff[];
  departments: Department[];
  stays: StayFacts[];
}) {
  const rights = useRights();
  const problems = useProblems();
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();
  const [loading, startLoading] = useTransition();
  const period = useMemo(() => resolvePeriod({ period: params.get("period"), from: params.get("from"), to: params.get("to") }, today), [params, today]);
  const names = useMemo(() => new Map(departments.map((d) => [d.code, d.name])), [departments]);
  const deptName = useCallback((code: string) => names.get(code) ?? departmentLabel(code), [names]);

  const go = (set: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(set)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    startLoading(() => router.replace(`${pathname}?${next.toString()}`, { scroll: false }));
  };
  const pickPeriod = (id: PeriodId) => (id === "custom" ? go({ period: "custom", from: period.from, to: period.to }) : go({ period: id, from: null, to: null }));

  const now = useMemo(() => summarize(tickets, period.from, period.to), [tickets, period]);
  const before = useMemo(() => summarize(tickets, period.prevFrom, period.prevTo), [tickets, period]);
  const perDay = useMemo(() => receivedByDay(tickets, period.days), [tickets, period]);
  const perHour = useMemo(() => receivedByHour(tickets, period.from, period.to), [tickets, period]);
  const peakHour = perHour.some((v) => v > 0) ? perHour.indexOf(Math.max(...perHour)) : undefined;
  const departmentsRows = useMemo(() => byDepartment(tickets, period), [tickets, period]);
  // the week's busy hours, for every service or one: where to put people (the planning)
  const [heatService, setHeatService] = useState("ALL");
  const heat = useMemo(() => receivedByWeekdayHour(tickets, period.from, period.to, heatService === "ALL" ? undefined : heatService), [tickets, period, heatService]);
  const heatOptions = useMemo(() => [{ value: "ALL", label: "Tous les services" }, ...departmentsRows.map((r) => ({ value: r.department, label: deptName(r.department) }))], [departmentsRows, deptName]);

  const withRooms = can(rights, "analytics.rooms");
  const prevDays = useMemo(() => period.days.map((_, i) => addDays(period.prevFrom, i)), [period]);
  const occupancy = useMemo(() => (withRooms ? occupancyByDay(stays, rooms.length, period.days) : []), [withRooms, stays, rooms.length, period.days]);
  const occupancyBefore = useMemo(() => (withRooms ? occupancyByDay(stays, rooms.length, prevDays) : []), [withRooms, stays, rooms.length, prevDays]);
  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const periodTickets = useMemo(() => tickets.filter((t) => t.created_at && hotelDay(t.created_at) >= period.from && hotelDay(t.created_at) <= period.to), [tickets, period]);

  const openRoom = useCallback((room: HotelRoom) => router.push(`/rooms/${room.room_number}`, { scroll: false }), [router]);
  const versus = `${period.days.length} jours précédents`;
  // the PDF's suggested name: ISO dates, which survive as a file name
  const exportedAt = usePrintReport(`Rapport d'analyse ${APP_NAME} ${period.from} au ${period.to}`);
  // a label under every column for a week; about eight across a longer period
  const step = Math.max(1, Math.ceil(period.days.length / 8));
  const dayTicks = period.days.map((d, i) => (i % step === 0 ? (period.days.length <= 7 ? WEEKDAY_NAMES[weekdayOf(d) - 1].slice(0, 3) + " " + Number(d.slice(8)) : formatDay(d).slice(0, 5)) : ""));

  return (
    <>
      {/* on paper, the report instead of the screen */}
      <AnalyticsReport
        period={period}
        exportedBy={exportedBy}
        exportedAt={exportedAt}
        now={now}
        before={before}
        perDay={perDay}
        perHour={perHour}
        departmentsRows={departmentsRows}
        periodTickets={periodTickets}
        departmentName={deptName}
        occupancy={withRooms ? { now: mean(occupancy), before: mean(occupancyBefore) } : null}
        rooms={withRooms ? rooms : null}
        staff={can(rights, "analytics.staff") ? staff : null}
        departments={departments}
      />
    <PageStack className="print:hidden">
      {/* the period: one row above everything it drives */}
      <Panel
        title={`Du ${formatDay(period.from)} au ${formatDay(period.to)}`}
        description={`Comparé aux ${versus} (du ${formatDay(period.prevFrom)} au ${formatDay(period.prevTo)}).`}
        icon={<ChartColumn />}
        actions={
          <>
            <ExportExcelButton
              fileName={`Requêtes ${APP_NAME} ${period.from} au ${period.to}`}
              sheets={() => requestsWorkbook({ tickets: periodTickets, departments: departmentsRows, departmentName: deptName, problemLabel: problems.label, staff: can(rights, "analytics.staff") ? staff : undefined })}
            />
            <ExportPdfButton />
          </>
        }
      >
        <div className="flex flex-wrap items-end gap-3">
          <div className="w-full sm:w-auto sm:min-w-96">
            <Segmented label="Période" hideLabel value={period.id} onChange={pickPeriod} options={PERIOD_OPTIONS} />
          </div>
          {period.id === "custom" && (
            <>
              <Field label="Du" htmlFor="period-from">
                <TextInput id="period-from" type="date" max={period.to} value={period.from} onChange={(e) => e.target.value && go({ period: "custom", from: e.target.value })} className="h-10 w-44" />
              </Field>
              <Field label="Au" htmlFor="period-to">
                <TextInput id="period-to" type="date" min={period.from} max={today} value={period.to} onChange={(e) => e.target.value && go({ period: "custom", to: e.target.value })} className="h-10 w-44" />
              </Field>
            </>
          )}
        </div>
      </Panel>

      <div className={cn("flex flex-col gap-4 transition-opacity md:gap-6", loading && "pointer-events-none opacity-50")} aria-busy={loading}>
        <KpiGrid>
          <Kpi label="Requêtes reçues" value={now.received} hint={<Trend now={now.received} before={before.received} versus={versus} />} icon={<Inbox />} />
          <Kpi label="Requêtes résolues" value={now.resolved} hint={<Trend now={now.resolved} before={before.resolved} versus={versus} better="up" />} icon={<CheckCircle2 />} />
          <Kpi
            label="Délai moyen de résolution"
            value={formatDuration(now.avgResolutionMinutes)}
            hint={<Trend now={now.avgResolutionMinutes} before={before.avgResolutionMinutes} versus={versus} better="down" />}
            icon={<Timer />}
          />
          {withRooms ? (
            <Kpi
              label="Occupation moyenne"
              value={percent(Math.round(mean(occupancy) * 1000), 1000)}
              hint={<Trend now={mean(occupancy)} before={mean(occupancyBefore)} versus={versus} better="up" />}
              icon={<BedDouble />}
            />
          ) : (
            <Kpi label="Heure de pointe" value={peakHour === undefined ? "–" : `${peakHour} h`} hint="Où arrivent le plus de requêtes" icon={<Clock />} />
          )}
        </KpiGrid>

        <div className="grid grid-cols-1 gap-section xl:grid-cols-2">
          <Panel title="Requêtes reçues par jour" description={plural(now.received, "requête") + " sur la période"} icon={<ClipboardList />}>
            {now.received ? (
              <ColumnChart values={perDay} labels={period.days.map(longDay)} ticks={dayTicks} format={count} label="Requêtes reçues par jour" />
            ) : (
              <EmptyState icon={<Inbox />} title="Aucune requête sur cette période" />
            )}
          </Panel>
          <Panel title="Requêtes par heure de la journée" description={peakHour === undefined ? "Aucune requête sur la période" : `Le plus de requêtes vers ${peakHour} h`} icon={<Clock />}>
            {now.received ? (
              <ColumnChart
                values={perHour}
                labels={perHour.map((_, h) => `${h} h – ${h + 1} h`)}
                ticks={perHour.map((_, h) => (h % 3 === 0 ? `${h} h` : ""))}
                format={count}
                label="Requêtes reçues par heure de la journée"
                highlight={peakHour}
              />
            ) : (
              <EmptyState icon={<Clock />} title="Aucune requête sur cette période" />
            )}
          </Panel>
        </div>

        <Panel
          title="Quand arrivent les requêtes"
          description="Par jour de la semaine et par heure, sur la période : plus c’est foncé, plus il y en a. De quoi prévoir l’emploi du temps."
          icon={<CalendarClock />}
          actions={departmentsRows.length > 1 ? <SelectField label="Service" value={heatService} onChange={setHeatService} options={heatOptions} /> : undefined}
        >
          {now.received ? (
            <HourHeatmap grid={heat} label="Requêtes reçues par jour de la semaine et par heure" unit={["requête", "requêtes"]} />
          ) : (
            <EmptyState icon={<CalendarClock />} title="Aucune requête sur cette période" />
          )}
        </Panel>

        <Panel title="Par service" description="Requêtes reçues et résolues sur la période, et délai de résolution" icon={<Building2 />}>
          {departmentsRows.length ? (
            <div className="-mx-1 overflow-x-auto">
              <table className="w-full min-w-[34rem] text-sm">
                <thead>
                  <tr className="border-b border-border text-left text-xs text-fg-muted">
                    <th className="px-2 py-2 font-medium">Service</th>
                    <th className="px-2 py-2 text-right font-medium">Reçues</th>
                    <th className="px-2 py-2 text-right font-medium">Évolution</th>
                    <th className="px-2 py-2 text-right font-medium">Résolues</th>
                    <th className="px-2 py-2 text-right font-medium">Délai moyen</th>
                  </tr>
                </thead>
                <tbody>
                  {departmentsRows.map((r) => (
                    <tr key={r.department} className="border-b border-border last:border-b-0">
                      <td className="px-2 py-2.5 text-fg">{deptName(r.department)}</td>
                      <td className="px-2 py-2.5 text-right font-medium tabular-nums text-fg">{r.received}</td>
                      <td className="px-2 py-2.5 text-right tabular-nums">
                        <Trend now={r.received} before={r.previous} short />
                      </td>
                      <td className="px-2 py-2.5 text-right tabular-nums text-fg-secondary">{r.resolved}</td>
                      <td className="px-2 py-2.5 text-right tabular-nums text-fg-secondary">{formatDuration(r.avgResolutionMinutes)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <EmptyState icon={<Building2 />} title="Aucune requête sur cette période" />
          )}
        </Panel>

        <ProblemsReport tickets={periodTickets} period={period} departmentName={deptName} />

        {withRooms && (
          <>
            <Panel title="Occupation par jour" description={`Part des ${plural(rooms.length, "chambre")} occupées chaque nuit, d’après les séjours`} icon={<BedDouble />}>
              <ColumnChart values={occupancy} labels={period.days.map(longDay)} ticks={dayTicks} format={(v) => percent(Math.round(v * 1000), 1000)} max={1} label="Taux d’occupation par jour" />
            </Panel>
            <AnalyticsView active rooms={rooms} tickets={periodTickets} onOpenRoom={openRoom} />
          </>
        )}

        {can(rights, "analytics.staff") && <Headcount staff={staff} departments={departments} />}
      </div>
    </PageStack>
    </>
  );
}

/**
 * The change against the period before, with an arrow. `better` says which way is
 * good (fewer minutes to resolve, more resolved); without it the change is neutral
 * (more requests is neither good nor bad).
 */
function Trend({ now, before, versus, better, short = false }: { now: number | null; before: number | null; versus?: string; better?: "up" | "down"; short?: boolean }): ReactNode {
  const pct = change(now, before);
  if (pct === null) return <span className="text-fg-muted">{short ? "–" : before === 0 && (now ?? 0) > 0 ? `Nouveau sur ${versus}` : "Pas de comparaison"}</span>;
  const tone = pct === 0 || !better ? "text-fg-muted" : (pct > 0) === (better === "up") ? "text-success" : "text-danger";
  const arrow = pct > 0 ? "↑" : pct < 0 ? "↓" : "=";
  return (
    <span className={tone}>
      {arrow} {Math.abs(pct)} %{short ? "" : ` vs ${versus}`}
    </span>
  );
}

/** HR: the headcount as it is today (not tied to the period). */
function Headcount({ staff, departments }: { staff: Staff[]; departments: Department[] }) {
  const names = useMemo(() => new Map(departments.map((d) => [d.code, d.name])), [departments]);
  const name = useCallback((code: string) => names.get(code) ?? departmentLabel(code), [names]);
  const headcount = useMemo(() => headcountByDepartment(staff, name), [staff, name]);
  const onShift = staff.filter((s) => s.shift_status === "ON_SHIFT").length;
  const largest = headcount[0];

  return (
    <>
      <KpiGrid>
        <Kpi label="Effectif actuel" value={staff.length} icon={<Users />} />
        <Kpi label="En service maintenant" value={onShift} hint={`${percent(onShift, staff.length)} du personnel`} tone="success" icon={<UserCheck />} />
        <Kpi label="Services pourvus" value={headcount.length} hint={`sur ${plural(departments.length, "service")}`} icon={<Building2 />} />
        <Kpi
          label="Service le plus important"
          value={largest ? largest.label : "–"}
          hint={largest ? plural(largest.values.onShift + largest.values.offShift, "employé") : "Aucun employé pour l’instant"}
          icon={<ChartColumn />}
        />
      </KpiGrid>
      <Panel title="Effectif par service, aujourd’hui" description="Employés en service et hors service" icon={<ChartColumn />}>
        {headcount.length > 0 ? (
          <RankedBreakdown rows={headcount} series={HEADCOUNT_SERIES} label="Effectif du personnel par service" unit={["employé", "employés"]} />
        ) : (
          <EmptyState icon={<Users />} title="Aucun employé pour l’instant" description="L’effectif s’affichera dès que des employés auront été ajoutés." />
        )}
      </Panel>
      <ServiceTeams staff={staff} />
    </>
  );
}
