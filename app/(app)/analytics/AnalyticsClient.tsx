"use client";

import { useCallback, useMemo, useState, useTransition } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import type { Department, HotelRoom, Reclamation, Staff } from "@/utils/roomsData";
import { RankedBreakdown, type Series } from "@/components/features/charts/Breakdown";
import { ColumnChart } from "@/components/features/charts/ColumnChart";
import { HourHeatmap } from "@/components/features/charts/HourHeatmap";
import { SelectField } from "@/components/features/Filters";
import { AnalyticsView } from "@/components/features/gm/AnalyticsView";
import { ProblemsReport, requestsFor } from "@/components/features/ProblemsReport";
import { headcountByDepartment } from "@/components/features/hr/staff";
import { ServiceTeams } from "@/components/features/hr/ServiceTeams";
import { Field, TextInput } from "@/components/features/Forms";
import { TabBar } from "@/components/ui/tab-bar";
import { BackLink, Line, Lines, Section } from "@/components/features/PageParts";
import { PageStack } from "@/components/features/Panel";
import { ChartBox, PeriodMenu, RequestsTab, RoomsTab } from "@/components/features/AnalyticsTabs";
import { AnalyticsReport } from "@/components/features/AnalyticsReport";
import { usePrintReport } from "@/components/features/PrintReport";
import { SendReportSheet } from "@/components/features/SendReportSheet";
import type { ReportReader } from "@/lib/server/reports";
import { ExportMenu } from "@/components/features/ExportMenu";
import { useProblems } from "@/components/app/HotelLists";
import { requestsWorkbook } from "@/lib/requests-workbook";
import {
  byDepartment,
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
import { WEEKDAY_NAMES, addDays, formatDay, formatDayTitle, weekdayOf } from "@/lib/calendar";
import { can } from "@/lib/permissions";
import { REQUEST_KINDS, requestKind } from "@/lib/request-kinds";
import { useRights } from "@/components/app/RightsProvider";
import { departmentLabel, percent } from "@/lib/format";
import { cn } from "@/lib/utils";
import { APP_NAME } from "@/lib/brand";

const HEADCOUNT_SERIES: Series[] = [
  { key: "onShift", label: "En service", color: "var(--success)" },
  { key: "offShift", label: "Hors service", color: "var(--text-muted)" },
];

const TABS = [
  { id: "reclamations", kind: "complaint", label: REQUEST_KINDS.complaint.plural },
  { id: "interventions", kind: "intervention", label: REQUEST_KINDS.intervention.plural },
  { id: "chambres", kind: "demand", label: "Chambres" },
] as const;

/** What « En détail » opens, in the address (?detail=…). */
const DETAIL_LABEL = {
  times: "Jours et heures d’affluence",
  problems: "Tous les problèmes signalés",
  occupancy: "Occupation par jour",
  rooms: "Toutes les chambres",
  team: "Effectif du personnel",
};
type DetailId = keyof typeof DETAIL_LABEL;

const count = (n: number) => String(n);

/**
 * Analytics over a period, compared with the one just before, in three tabs: réclamations,
 * interventions, and the rooms with the demandes to the gouvernante. Each shows its numbers
 * and its lists, the rest behind « En détail ». The rooms need their own right; the
 * headcount is for HR. The tab, the period and the open detail are in the address, so a
 * view can be shared. « Exporter » covers every type: the official report
 * (AnalyticsReport) or a workbook.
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
  const departmentsRows = useMemo(() => byDepartment(tickets, period), [tickets, period]);
  const withRooms = can(rights, "analytics.rooms");
  const tabs = withRooms ? TABS : TABS.filter((t) => t.id !== "chambres");
  const tab = tabs.find((t) => t.id === params.get("tab")) ?? tabs[0];
  const ofKind = useMemo(() => tickets.filter((t) => requestKind(t.department) === tab.kind), [tickets, tab.kind]);

  // the week's busy hours, for every service or one: where to put people (the planning)
  const [heatService, setHeatService] = useState("ALL");
  const heat = useMemo(() => receivedByWeekdayHour(ofKind, period.from, period.to, heatService === "ALL" ? undefined : heatService), [ofKind, period, heatService]);
  const heatOptions = useMemo(() => [{ value: "ALL", label: "Tous les services" }, ...departmentsRows.filter((r) => requestKind(r.department) === tab.kind).map((r) => ({ value: r.department, label: deptName(r.department) }))], [departmentsRows, tab.kind, deptName]);

  const prevDays = useMemo(() => period.days.map((_, i) => addDays(period.prevFrom, i)), [period]);
  const occupancy = useMemo(() => (withRooms ? occupancyByDay(stays, rooms.length, period.days) : []), [withRooms, stays, rooms.length, period.days]);
  const occupancyBefore = useMemo(() => (withRooms ? occupancyByDay(stays, rooms.length, prevDays) : []), [withRooms, stays, rooms.length, prevDays]);
  const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const periodTickets = useMemo(() => tickets.filter((t) => t.created_at && hotelDay(t.created_at) >= period.from && hotelDay(t.created_at) <= period.to), [tickets, period]);

  const periodOfKind = useMemo(() => periodTickets.filter((t) => requestKind(t.department) === tab.kind), [periodTickets, tab.kind]);
  const kindPerDay = useMemo(() => receivedByDay(periodOfKind, period.days), [periodOfKind, period]);

  const openRoom = useCallback((room: HotelRoom) => router.push(`/rooms/${room.room_number}`, { scroll: false }), [router]);
  const withStaff = can(rights, "analytics.staff");
  const details: DetailId[] = [...(tab.id === "chambres" ? (["occupancy", "rooms", "problems"] as const) : (["times", "problems"] as const)), ...(withStaff ? (["team"] as const) : [])];
  const detail = details.find((id) => id === params.get("detail")) ?? null;
  const detailLabel = (id: DetailId) => (id === "problems" && tab.id === "chambres" ? "Demandes les plus fréquentes" : DETAIL_LABEL[id]);
  const hrefFor = (id: DetailId | null, tabId: string = tab.id) => {
    const next = new URLSearchParams();
    if (tabId !== TABS[0].id) next.set("tab", tabId);
    for (const key of ["period", "from", "to"]) if (params.get(key)) next.set(key, params.get(key)!);
    if (id) next.set("detail", id);
    return next.size ? `${pathname}?${next.toString()}` : pathname;
  };
  // the page already holds the three tabs' data: no server round trip
  const pickTab = (id: string) => {
    setHeatService("ALL");
    window.history.replaceState(null, "", hrefFor(null, id));
  };
  const [sending, setSending] = useState(false);
  const exportMenu = (
    <ExportMenu
      onSend={readers.length ? () => setSending(true) : undefined}
      fileName={`Requêtes ${APP_NAME} ${period.from} au ${period.to}`}
      sheets={() => requestsWorkbook({ tickets: periodTickets, departments: departmentsRows, departmentName: deptName, problemLabel: problems.label, staff: withStaff ? staff : undefined })}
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
        staff={withStaff ? staff : null}
        departments={departments}
      />
      <SendReportSheet open={sending} onOpenChange={setSending} period={period} readers={readers} />
      <PageStack className="print:hidden">
        <div className="flex flex-col gap-3">
          {detail ? <BackLink href={hrefFor(null)}>{tab.label}</BackLink> : <TabBar label="Analyses" tabs={tabs} value={tab.id} onChange={pickTab} />}
          <div className="flex items-center justify-between gap-3">
            <PeriodMenu period={period} onPick={pickPeriod} />
            {exportMenu}
          </div>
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
            <ProblemsReport kind={tab.kind} tickets={periodOfKind} period={period} departmentName={deptName} />
          ) : detail === "rooms" ? (
            <AnalyticsView active rooms={rooms} tickets={periodTickets} onOpenRoom={openRoom} />
          ) : detail === "occupancy" ? (
            <Section title={DETAIL_LABEL.occupancy}>
              <ChartBox>
                <ColumnChart values={occupancy} labels={period.days.map(formatDayTitle)} ticks={dayTicks} format={(v) => percent(Math.round(v * 1000), 1000)} max={1} label="Taux d’occupation par jour" />
              </ChartBox>
            </Section>
          ) : detail === "times" ? (
            <>
              <Section title={`${tab.label} par jour`}>
                <ChartBox>
                  <ColumnChart values={kindPerDay} labels={period.days.map(formatDayTitle)} ticks={dayTicks} format={count} label={`${tab.label} par jour`} />
                </ChartBox>
              </Section>
              <Section title="Par jour et par heure" action={heatOptions.length > 2 ? <SelectField label="Service" value={heatService} onChange={setHeatService} options={heatOptions} /> : undefined}>
                <ChartBox>
                  <HourHeatmap grid={heat} label={`${tab.label} par jour de la semaine et par heure`} unit={[REQUEST_KINDS[tab.kind].one, REQUEST_KINDS[tab.kind].many]} />
                </ChartBox>
              </Section>
            </>
          ) : detail === "team" ? (
            <Headcount staff={staff} departments={departments} />
          ) : (
            <>
              {tab.id === "chambres" ? (
                <RoomsTab rooms={rooms} periodTickets={periodTickets} demands={ofKind} periodDemands={periodOfKind} period={period} occupancy={{ now: mean(occupancy), before: mean(occupancyBefore) }} />
              ) : (
                <RequestsTab kind={tab.kind} tickets={ofKind} periodTickets={periodOfKind} period={period} departmentName={deptName} />
              )}
              <Section title="En détail">
                <Lines>
                  {details.map((id) => (
                    <Line key={id} title={detailLabel(id)} href={hrefFor(id)} chevron />
                  ))}
                  <Line title={`Toutes les ${REQUEST_KINDS[tab.kind].many}`} href={requestsFor(tab.kind, period)} chevron />
                </Lines>
              </Section>
            </>
          )}
        </div>
      </PageStack>
    </>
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
