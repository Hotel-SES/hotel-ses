"use client";

import { useCallback, useMemo, useState, useTransition, type ReactNode } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { Department, HotelRoom, Reclamation, Staff } from "@/utils/roomsData";
import { RankedBreakdown, type Series } from "@/components/features/charts/Breakdown";
import { ColumnChart } from "@/components/features/charts/ColumnChart";
import { HourHeatmap } from "@/components/features/charts/HourHeatmap";
import { SelectField } from "@/components/features/Filters";
import { AnalyticsView } from "@/components/features/gm/AnalyticsView";
import { ProblemsReport } from "@/components/features/ProblemsReport";
import { headcountByDepartment } from "@/components/features/hr/staff";
import { ServiceTeams } from "@/components/features/hr/ServiceTeams";
import { Field, TextInput } from "@/components/features/Forms";
import { TabBar } from "@/components/ui/tab-bar";
import { BackLink, Figure, Figures, Line, Lines, Section, SummaryLine } from "@/components/features/PageParts";
import { PageStack } from "@/components/features/Panel";
import { AnalyticsReport } from "@/components/features/AnalyticsReport";
import { usePrintReport } from "@/components/features/PrintReport";
import { SendReportSheet } from "@/components/features/SendReportSheet";
import type { ReportReader } from "@/lib/server/reports";
import { ExportMenu } from "@/components/features/ExportMenu";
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
import { WEEKDAY_NAMES, addDays, formatDay, formatDayTitle, formatSpan, weekdayOf } from "@/lib/calendar";
import { can } from "@/lib/permissions";
import { useRights } from "@/components/app/RightsProvider";
import { departmentLabel, percent, plural } from "@/lib/format";
import { cn } from "@/lib/utils";
import { APP_NAME } from "@/lib/brand";

const HEADCOUNT_SERIES: Series[] = [
  { key: "onShift", label: "En service", color: "var(--success)" },
  { key: "offShift", label: "Hors service", color: "var(--text-muted)" },
];

const PERIOD_TABS = PERIOD_OPTIONS.map((o) => ({ id: o.value, label: o.label }));

/** What « En détail » opens, in the address (?detail=…). */
const DETAIL_LABEL = { problems: "Problèmes les plus fréquents", rooms: "Chambres à surveiller", teams: "Équipes et délais", times: "Jours et heures d’affluence" };
type DetailId = keyof typeof DETAIL_LABEL;

const count = (n: number) => String(n);

/**
 * Analytics over a period, compared with the one just before: four numbers and the busy
 * hours, then each subject behind its line. Room trends are for management, the headcount
 * for HR. The period and the open subject are in the address, so a view can be shared.
 * « Exporter » prints the official report (AnalyticsReport) or gives a workbook.
 */
export function AnalyticsClient({
  exportedBy,
  today,
  rooms,
  tickets,
  staff,
  departments,
  stays,
  readers,
}: {
  /** Who is signed in, for the report: « Mohamed Ben Ali, Direction ». */
  exportedBy: string;
  today: string;
  rooms: HotelRoom[];
  tickets: Reclamation[];
  staff: Staff[];
  departments: Department[];
  stays: StayFacts[];
  /** Who the report can be sent to. */
  readers: ReportReader[];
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
  const versus = `${period.days.length} j avant`;
  const details = (Object.keys(DETAIL_LABEL) as DetailId[]).filter((id) => id !== "rooms" || withRooms);
  const detail = details.find((id) => id === params.get("detail")) ?? null;
  const hrefFor = (id: DetailId | null) => {
    const next = new URLSearchParams();
    for (const key of ["period", "from", "to"]) if (params.get(key)) next.set(key, params.get(key)!);
    if (id) next.set("detail", id);
    return next.size ? `${pathname}?${next.toString()}` : pathname;
  };
  const [sending, setSending] = useState(false);
  const exportMenu = (
    <ExportMenu
      onSend={readers.length ? () => setSending(true) : undefined}
      fileName={`Requêtes ${APP_NAME} ${period.from} au ${period.to}`}
      sheets={() => requestsWorkbook({ tickets: periodTickets, departments: departmentsRows, departmentName: deptName, problemLabel: problems.label, staff: can(rights, "analytics.staff") ? staff : undefined })}
    />
  );
  // the PDF's suggested name: ISO dates, which survive as a file name
  const exportedAt = usePrintReport(`Rapport d'analyse ${APP_NAME} ${period.from} au ${period.to}`);
  // a label under every column for a week; about six across a longer period
  const step = Math.max(1, Math.ceil(period.days.length / 6));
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
      <SendReportSheet open={sending} onOpenChange={setSending} period={period} readers={readers} />
      <PageStack className="print:hidden">
        <div className="flex flex-col gap-3">
          {detail && <BackLink href={hrefFor(null)}>Analyses</BackLink>}
          <SummaryLine action={exportMenu}>{formatSpan(period.from, period.to)}</SummaryLine>
          <TabBar label="Période" tabs={PERIOD_TABS} value={period.id} onChange={pickPeriod} />
          {period.id === "custom" && (
            <div className="grid grid-cols-2 gap-3 sm:max-w-md">
              <Field label="Du" htmlFor="period-from">
                <TextInput id="period-from" type="date" max={period.to} value={period.from} onChange={(e) => e.target.value && go({ period: "custom", from: e.target.value })} />
              </Field>
              <Field label="Au" htmlFor="period-to">
                <TextInput id="period-to" type="date" min={period.from} max={today} value={period.to} onChange={(e) => e.target.value && go({ period: "custom", to: e.target.value })} />
              </Field>
            </div>
          )}
        </div>

        <div className={cn("flex flex-col gap-6 transition-opacity", loading && "pointer-events-none opacity-50")} aria-busy={loading}>
          {detail === "problems" ? (
            <ProblemsReport tickets={periodTickets} period={period} departmentName={deptName} />
          ) : detail === "rooms" ? (
            <>
              <AnalyticsView active rooms={rooms} tickets={periodTickets} onOpenRoom={openRoom} />
              <Section title="Occupation par jour">
                <ChartBox>
                  <ColumnChart values={occupancy} labels={period.days.map(formatDayTitle)} ticks={dayTicks} format={(v) => percent(Math.round(v * 1000), 1000)} max={1} label="Taux d’occupation par jour" />
                </ChartBox>
              </Section>
            </>
          ) : detail === "times" ? (
            <>
              <Section title="Requêtes reçues par jour">
                <ChartBox>
                  <ColumnChart values={perDay} labels={period.days.map(formatDayTitle)} ticks={dayTicks} format={count} label="Requêtes reçues par jour" />
                </ChartBox>
              </Section>
              <Section title="Par jour et par heure" action={departmentsRows.length > 1 ? <SelectField label="Service" value={heatService} onChange={setHeatService} options={heatOptions} /> : undefined}>
                <ChartBox>
                  <HourHeatmap grid={heat} label="Requêtes reçues par jour de la semaine et par heure" unit={["requête", "requêtes"]} />
                </ChartBox>
              </Section>
            </>
          ) : detail === "teams" ? (
            <>
              <Section title="Par service">
                {departmentsRows.length ? (
                  <Lines>
                    {departmentsRows.map((r) => (
                      <Line
                        key={r.department}
                        title={deptName(r.department)}
                        detail={
                          <>
                            {plural(r.received, "reçue")} <Trend now={r.received} before={r.previous} bare /> · {plural(r.resolved, "résolue")}
                          </>
                        }
                        trailing={
                          <span className="shrink-0 text-right">
                            <span className="block text-sm font-medium tabular-nums">{formatDuration(r.avgResolutionMinutes)}</span>
                            <span className="block text-xs text-fg-muted">délai moyen</span>
                          </span>
                        }
                      />
                    ))}
                  </Lines>
                ) : (
                  <p className="text-sm text-fg-muted">Aucune requête sur cette période.</p>
                )}
              </Section>
              {can(rights, "analytics.staff") && <Headcount staff={staff} departments={departments} />}
            </>
          ) : (
            <>
              <Figures>
                <Figure value={now.received} label="Requêtes reçues" hint={<Trend now={now.received} before={before.received} versus={versus} />} />
                <Figure value={now.resolved} label="Résolues" tone="success" hint={<Trend now={now.resolved} before={before.resolved} versus={versus} better="up" />} />
                <Figure
                  value={formatDuration(now.avgResolutionMinutes)}
                  label="Délai moyen"
                  tone={(change(now.avgResolutionMinutes, before.avgResolutionMinutes) ?? 0) > 0 ? "danger" : "neutral"}
                  hint={<Trend now={now.avgResolutionMinutes} before={before.avgResolutionMinutes} versus={versus} better="down" />}
                />
                {withRooms ? (
                  <Figure value={percent(Math.round(mean(occupancy) * 1000), 1000)} label="Occupation" hint={<Trend now={mean(occupancy)} before={mean(occupancyBefore)} versus={versus} better="up" />} />
                ) : (
                  <Figure value={peakHour === undefined ? "–" : `${peakHour} h`} label="Heure de pointe" />
                )}
              </Figures>
              <Section title="Heures les plus chargées">
                <ChartBox>
                  <ColumnChart
                    values={perHour}
                    labels={perHour.map((_, h) => `${h} h – ${h + 1} h`)}
                    ticks={perHour.map((_, h) => (h % 6 === 0 ? `${h} h` : ""))}
                    format={count}
                    label="Requêtes reçues par heure de la journée"
                    highlight={peakHour}
                  />
                </ChartBox>
              </Section>
              <Section title="En détail">
                <Lines>
                  {details.map((id) => (
                    <Line key={id} title={DETAIL_LABEL[id]} href={hrefFor(id)} chevron />
                  ))}
                </Lines>
              </Section>
            </>
          )}
        </div>
      </PageStack>
    </>
  );
}

function ChartBox({ children }: { children: ReactNode }) {
  return <div className="rounded-xl border border-border bg-surface px-4 pb-3 pt-6 shadow-card">{children}</div>;
}

/**
 * The change against the period before, with an arrow. `better` says which way is
 * good (fewer minutes to resolve, more resolved); without it the change is neutral
 * (more requests is neither good nor bad).
 */
function Trend({ now, before, versus, better, bare = false }: { now: number | null; before: number | null; versus?: string; better?: "up" | "down"; /** Nothing at all without a comparison. */ bare?: boolean }): ReactNode {
  const pct = change(now, before);
  if (pct === null) return bare ? null : <span className="text-fg-muted">Pas de comparaison</span>;
  const tone = pct === 0 || !better ? "text-fg-muted" : (pct > 0) === (better === "up") ? "text-success" : "text-danger";
  const arrow = pct > 0 ? "↑" : pct < 0 ? "↓" : "=";
  return (
    <span className="tabular-nums">
      <span className={tone}>
        {arrow} {Math.abs(pct)} %
      </span>
      {versus && ` vs ${versus}`}
    </span>
  );
}

/** HR: the headcount as it is today (not tied to the period). */
function Headcount({ staff, departments }: { staff: Staff[]; departments: Department[] }) {
  const names = useMemo(() => new Map(departments.map((d) => [d.code, d.name])), [departments]);
  const name = useCallback((code: string) => names.get(code) ?? departmentLabel(code), [names]);
  const headcount = useMemo(() => headcountByDepartment(staff, name), [staff, name]);
  const onShift = staff.filter((s) => s.shift_status === "ON_SHIFT").length;

  return (
    <>
      <Section title="Effectif aujourd’hui" count={staff.length} action={<span className="text-sm text-fg-muted">{onShift} en service</span>}>
        {headcount.length > 0 ? (
          <ChartBox>
            <RankedBreakdown rows={headcount} series={HEADCOUNT_SERIES} label="Effectif du personnel par service" unit={["employé", "employés"]} />
          </ChartBox>
        ) : (
          <p className="text-sm text-fg-muted">Aucun employé pour l’instant.</p>
        )}
      </Section>
      <ServiceTeams staff={staff} />
    </>
  );
}
