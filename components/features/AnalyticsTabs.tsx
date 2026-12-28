"use client";

import { useMemo, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import type { HotelRoom, Reclamation } from "@/utils/roomsData";
import { useBlocks } from "@/components/app/HotelLists";
import { Button } from "@/components/ui/button";
import { OriginDropdown } from "@/components/ui/origin-dropdown";
import { ColumnChart } from "@/components/features/charts/ColumnChart";
import { Figure, Figures, Line, Lines, MenuItem, Section } from "@/components/features/PageParts";
import { ProblemBars } from "@/components/features/ProblemBars";
import { requestsFor, topProblems } from "@/components/features/ProblemsReport";
import { PERIOD_OPTIONS, byDepartment, change, formatDuration, receivedByHour, summarize, type Period, type PeriodId } from "@/lib/analytics";
import { formatSpan } from "@/lib/calendar";
import { percent, plural } from "@/lib/format";
import { REQUEST_KINDS, type RequestKind } from "@/lib/request-kinds";
import { roomLocation } from "@/lib/rooms";
import { summarizeRooms } from "@/utils/roomAnalytics";

/** Lines a list of a tab shows; the rest is behind « En détail ». */
const TOP = 5;

const versusOf = (period: Period) => `${period.days.length} j avant`;

/** The dates shown, and the choice of others. */
export function PeriodMenu({ period, onPick }: { period: Period; onPick: (id: PeriodId) => void }) {
  return (
    <OriginDropdown
      panelLabel="Période"
      panelClassName="p-1.5"
      trigger={({ open, toggle, panelId }) => (
        <Button variant="outline" size="touch" onClick={toggle} aria-haspopup="menu" aria-expanded={open} aria-controls={panelId} rightIcon={<ChevronDown className="size-4 text-fg-muted" aria-hidden />}>
          <span className="sr-only">Période : </span>
          {formatSpan(period.from, period.to, true)}
        </Button>
      )}
    >
      {({ close }) =>
        PERIOD_OPTIONS.map((o) => (
          <MenuItem key={o.value} checked={period.id === o.value} onClick={() => (close(), onPick(o.value))}>
            {o.label}
          </MenuItem>
        ))
      }
    </OriginDropdown>
  );
}

/** Réclamations or interventions over the period: four numbers, the most reported problems, then the services or the busy hours. */
export function RequestsTab({ kind, tickets, periodTickets, period, departmentName }: { kind: Exclude<RequestKind, "demand">; /** Of this type, whatever their date. */ tickets: readonly Reclamation[]; /** Of this type, received over the period. */ periodTickets: readonly Reclamation[]; period: Period; departmentName: (code: string) => string }) {
  const now = useMemo(() => summarize(tickets, period.from, period.to), [tickets, period]);
  const before = useMemo(() => summarize(tickets, period.prevFrom, period.prevTo), [tickets, period]);
  const perHour = useMemo(() => receivedByHour(periodTickets, period.from, period.to), [periodTickets, period]);
  const services = useMemo(() => byDepartment(tickets, period), [tickets, period]);
  const peak = Math.max(...perHour);
  const peakHour = peak > 0 ? perHour.indexOf(peak) : undefined;
  const fromReviews = periodTickets.filter((t) => t.source === "review").length;
  const versus = versusOf(period);
  const words = REQUEST_KINDS[kind];

  return (
    <>
      <Figures>
        <Figure value={now.received} label="Reçues" hint={<Trend now={now.received} before={before.received} versus={versus} />} />
        <Figure value={now.resolved} label="Résolues" tone="success" hint={<Trend now={now.resolved} before={before.resolved} versus={versus} better="up" />} />
        <Figure
          value={formatDuration(now.avgResolutionMinutes)}
          label="Délai moyen"
          tone={(change(now.avgResolutionMinutes, before.avgResolutionMinutes) ?? 0) > 0 ? "danger" : "neutral"}
          hint={<Trend now={now.avgResolutionMinutes} before={before.avgResolutionMinutes} versus={versus} better="down" />}
        />
        {kind === "complaint" ? (
          <Figure value={fromReviews} label={fromReviews > 1 ? "Venues d’un avis" : "Venue d’un avis"} />
        ) : (
          <Figure value={peakHour === undefined ? "–" : `${peakHour} h`} label="Heure de pointe" hint={peakHour !== undefined && plural(peak, words.one, words.many)} />
        )}
      </Figures>
      <SideBySide>
        <Section title={kind === "complaint" ? "Les plus signalées" : "Les pannes les plus fréquentes"}>
          <TopProblems kind={kind} tickets={periodTickets} period={period} />
        </Section>
        {kind === "complaint" ? (
          <Section title="Par service">
            {services.length ? (
              <Lines>
                {services.map((r) => (
                  <Line
                    key={r.department}
                    title={departmentName(r.department)}
                    detail={
                      <>
                        {plural(r.received, "reçue")} <Trend now={r.received} before={r.previous} bare /> · {plural(r.resolved, "résolue")}
                      </>
                    }
                    trailing={<Measure value={formatDuration(r.avgResolutionMinutes)} label="délai moyen" />}
                  />
                ))}
              </Lines>
            ) : (
              <Nothing kind={kind} />
            )}
          </Section>
        ) : (
          <Section title="Heures les plus chargées">
            <ChartBox>
              <ColumnChart
                values={perHour}
                labels={perHour.map((_, h) => `${h} h – ${h + 1} h`)}
                ticks={perHour.map((_, h) => (h % 6 === 0 ? `${h} h` : ""))}
                format={String}
                label="Interventions reçues par heure de la journée"
                highlight={peakHour}
              />
            </ChartBox>
          </Section>
        )}
      </SideBySide>
    </>
  );
}

/** The rooms over the period: how full, which ones keep having problems, and what the gouvernante was asked for. */
export function RoomsTab({ rooms, demands, periodTickets, periodDemands, period, occupancy }: { rooms: HotelRoom[]; /** Every request received over the period, whatever its type. */ periodTickets: Reclamation[]; /** The demandes, whatever their date. */ demands: readonly Reclamation[]; periodDemands: readonly Reclamation[]; period: Period; /** Mean occupancy now and before (0–1). */ occupancy: { now: number; before: number } }) {
  const blocks = useBlocks();
  const summary = useMemo(() => summarizeRooms(rooms, periodTickets), [rooms, periodTickets]);
  const done = useMemo(() => summarize(demands, period.from, period.to), [demands, period]);
  const top = summary.repeated[0] ?? summary.reported[0];

  return (
    <>
      <Figures>
        <Figure value={percent(Math.round(occupancy.now * 1000), 1000)} label="Occupation" hint={<Trend now={occupancy.now} before={occupancy.before} versus={versusOf(period)} better="up" />} />
        <Figure value={summary.reported.length} label="Avec requêtes" hint={`sur ${plural(rooms.length, "chambre")}`} />
        <Figure value={summary.repeated.length} label="2 requêtes ou plus" />
        <Figure value={top ? top.room.room_number : "–"} label="La plus signalée" tone={top ? "warning" : "neutral"} hint={top && plural(top.count, "requête")} />
      </Figures>
      <SideBySide>
        <Section title="Chambres à surveiller">
          {summary.repeated.length ? (
            <Lines>
              {summary.repeated.slice(0, TOP).map(({ room, count }) => (
                <Line key={room.id} href={`/rooms/${room.room_number}`} title={room.room_number} detail={roomLocation(room, blocks.label)} trailing={<Measure value={count} label="requêtes" />} chevron />
              ))}
            </Lines>
          ) : (
            <p className="text-sm text-fg-muted">Aucune chambre avec plusieurs requêtes sur cette période.</p>
          )}
        </Section>
        <Section title="Demandes à la gouvernance" count={periodDemands.length}>
          <TopProblems kind="demand" tickets={periodDemands} period={period} />
          {done.resolved > 0 && (
            <p className="mt-3 text-sm text-fg-muted">
              {plural(done.resolved, "résolue")}, en {formatDuration(done.avgResolutionMinutes)} en moyenne
            </p>
          )}
        </Section>
      </SideBySide>
    </>
  );
}

function TopProblems({ kind, tickets, period }: { kind: RequestKind; tickets: readonly Reclamation[]; period: Period }) {
  const top = useMemo(() => topProblems(tickets, TOP), [tickets]);
  return top.length ? <ProblemBars problems={top} href={(p) => requestsFor(kind, period, p.key)} /> : <Nothing kind={kind} />;
}

const Nothing = ({ kind }: { kind: RequestKind }) => <p className="text-sm text-fg-muted">Aucune {REQUEST_KINDS[kind].one} sur cette période.</p>;

const SideBySide = ({ children }: { children: ReactNode }) => <div className="grid grid-cols-1 gap-x-8 gap-y-6 xl:grid-cols-2">{children}</div>;

const Measure = ({ value, label }: { value: ReactNode; label: string }) => (
  <span className="shrink-0 text-right">
    <span className="block text-sm font-medium tabular-nums">{value}</span>
    <span className="block text-xs text-fg-muted">{label}</span>
  </span>
);

export function ChartBox({ children }: { children: ReactNode }) {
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
