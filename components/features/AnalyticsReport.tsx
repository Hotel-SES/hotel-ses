"use client";

import { useMemo, type ReactNode } from "react";
import type { Department, HotelRoom, Reclamation, Staff } from "@/utils/roomsData";
import { useBlocks, useHotel, useProblems } from "@/components/app/HotelLists";
import { HotelLogo } from "@/components/app/HotelLogo";
import { APP_NAME } from "@/lib/brand";
import { headcountByDepartment } from "@/components/features/hr/staff";
import { change, formatDuration, type DepartmentRow, type Period, type RequestSummary } from "@/lib/analytics";
import { formatDay } from "@/lib/calendar";
import { percent } from "@/lib/format";
import { OTHER_PROBLEM, countProblems } from "@/lib/problems";
import { computeAllRoomsAnalytics } from "@/utils/roomAnalytics";

/** Problems ranked by name before the rest is summed up; every « Autre » name is still listed. */
const RANKED_PROBLEMS = 8;
/** Rooms listed, most requests first. */
const LISTED_ROOMS = 12;

const signed = (pct: number | null) => (pct === null ? "—" : `${pct > 0 ? "+" : pct < 0 ? "−" : ""}${Math.abs(pct)} %`);
const duration = (minutes: number | null) => (minutes === null ? "—" : formatDuration(minutes));
const share = (part: number, total: number) => (total ? percent(part, total) : "—");
/** « 2 · B »: floor and block, short enough for a column. */
/** "2 · Bloc B": short, the column stays on one line. */
const place = (room: HotelRoom, blockName: (code: string) => string) => `${room.floor} · ${blockName(room.block)}`;

/**
 * Analyses on paper: the period's report as an official document, not the screen.
 * Tables, two small charts, who exported it and when, page numbers, a line to sign.
 * Hidden on screen; printing hides the screen and shows this (app/globals.css,
 * `.print-report`). Every figure comes from the page's own calculations, so paper and
 * screen always agree. Each role gets the sections its screen has.
 */
export function AnalyticsReport({
  period,
  exportedBy,
  exportedAt,
  now,
  before,
  perDay,
  perHour,
  departmentsRows,
  periodTickets,
  departmentName,
  occupancy,
  rooms,
  staff,
  departments,
}: {
  period: Period;
  /** « Mohamed Ben Ali, Direction ». */
  exportedBy: string;
  /** Set when printing starts, hotel time. */
  exportedAt: string | null;
  now: RequestSummary;
  before: RequestSummary;
  perDay: number[];
  perHour: number[];
  departmentsRows: DepartmentRow[];
  /** The requests received over the period. */
  periodTickets: Reclamation[];
  departmentName: (code: string) => string;
  /** Mean occupancy now and before (0–1), when the role sees rooms. */
  occupancy: { now: number; before: number } | null;
  /** The hotel's rooms when the role sees room trends, else null. */
  rooms: HotelRoom[] | null;
  /** The staff and services when the role sees the headcount, else null. */
  staff: Staff[] | null;
  departments: Department[];
}) {
  const catalog = useProblems();
  const blocks = useBlocks();
  const hotel = useHotel();
  const peakHour = perHour.some((v) => v > 0) ? perHour.indexOf(Math.max(...perHour)) : null;

  const problems = useMemo(() => {
    const counts = countProblems(periodTickets);
    const ranked = counts.slice(0, RANKED_PROBLEMS);
    const rest = counts.slice(RANKED_PROBLEMS);
    return {
      ranked,
      listedRest: rest.filter((c) => c.category !== OTHER_PROBLEM).reduce((n, c) => n + c.count, 0),
      othersRest: rest.filter((c) => c.category === OTHER_PROBLEM),
    };
  }, [periodTickets]);

  const roomRows = useMemo(() => {
    if (!rooms) return null;
    const analytics = computeAllRoomsAnalytics(rooms, periodTickets);
    const concerned = rooms
      .map((room) => ({ room, s: analytics.get(room.id)! }))
      .filter((r) => r.s && r.s.totalTickets > 0)
      .sort((a, b) => b.s.totalTickets - a.s.totalTickets || a.room.room_number.localeCompare(b.room.room_number, undefined, { numeric: true }));
    return { concerned: concerned.length, repeated: concerned.filter((r) => r.s.totalTickets >= 2).length, listed: concerned.slice(0, LISTED_ROOMS) };
  }, [rooms, periodTickets]);

  const headcount = useMemo(() => (staff ? headcountByDepartment(staff, departmentName) : null), [staff, departmentName]);

  const sections: { title: string; body: ReactNode }[] = [];

  sections.push({
    title: "Indicateurs",
    body: (
      <table>
        <thead>
          <tr>
            <th>Indicateur</th>
            <th className="r">Période</th>
            <th className="r">Période précédente</th>
            <th className="r">Évolution</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Demandes reçues</td>
            <td className="r">{now.received}</td>
            <td className="r">{before.received}</td>
            <td className="r">{signed(change(now.received, before.received))}</td>
          </tr>
          <tr>
            <td>Demandes résolues</td>
            <td className="r">{now.resolved}</td>
            <td className="r">{before.resolved}</td>
            <td className="r">{signed(change(now.resolved, before.resolved))}</td>
          </tr>
          <tr>
            <td>Délai moyen de résolution</td>
            <td className="r">{duration(now.avgResolutionMinutes)}</td>
            <td className="r">{duration(before.avgResolutionMinutes)}</td>
            <td className="r">{signed(change(now.avgResolutionMinutes, before.avgResolutionMinutes))}</td>
          </tr>
          {occupancy && rooms ? (
            <tr>
              <td>Occupation moyenne ({rooms.length} chambres)</td>
              <td className="r">{percent(Math.round(occupancy.now * 1000), 1000)}</td>
              <td className="r">{percent(Math.round(occupancy.before * 1000), 1000)}</td>
              <td className="r">{signed(change(occupancy.now, occupancy.before))}</td>
            </tr>
          ) : (
            <tr>
              <td>Heure de pointe</td>
              <td className="r">{peakHour === null ? "—" : `${peakHour} h – ${peakHour + 1} h`}</td>
              <td className="r">—</td>
              <td className="r">—</td>
            </tr>
          )}
          {roomRows && (
            <>
              <tr>
                <td>Chambres avec au moins une demande</td>
                <td className="r">{roomRows.concerned}</td>
                <td className="r">—</td>
                <td className="r">—</td>
              </tr>
              <tr>
                <td>Chambres avec 2 demandes ou plus</td>
                <td className="r">{roomRows.repeated}</td>
                <td className="r">—</td>
                <td className="r">—</td>
              </tr>
            </>
          )}
        </tbody>
      </table>
    ),
  });

  if (now.received) {
    const step = Math.max(1, Math.ceil(period.days.length / 6));
    sections.push({
      title: "Évolution des demandes",
      body: (
        <div className="charts">
          <figure>
            <figcaption>
              Demandes reçues par jour <span>· {now.received} sur la période</span>
            </figcaption>
            <Bars values={perDay} labels={period.days.map((d, i) => (i % step === 0 ? formatDay(d).slice(0, 5) : ""))} />
          </figure>
          <figure>
            <figcaption>
              Demandes par heure de la journée {peakHour !== null && <span>· pic vers {peakHour} h</span>}
            </figcaption>
            <Bars values={perHour} labels={perHour.map((_, h) => (h % 3 === 0 ? `${h} h` : ""))} />
          </figure>
        </div>
      ),
    });
  }

  sections.push({
    title: "Demandes par service",
    body: departmentsRows.length ? (
      <table>
        <thead>
          <tr>
            <th>Service</th>
            <th className="r">Reçues</th>
            <th className="r">Période précédente</th>
            <th className="r">Évolution</th>
            <th className="r">Résolues</th>
            <th className="r">Délai moyen</th>
          </tr>
        </thead>
        <tbody>
          {departmentsRows.map((r) => (
            <tr key={r.department}>
              <td>{departmentName(r.department)}</td>
              <td className="r">{r.received}</td>
              <td className="r">{r.previous}</td>
              <td className="r">{signed(change(r.received, r.previous))}</td>
              <td className="r">{r.resolved}</td>
              <td className="r">{duration(r.avgResolutionMinutes)}</td>
            </tr>
          ))}
          <tr className="total">
            <td>Total</td>
            <td className="r">{now.received}</td>
            <td className="r">{before.received}</td>
            <td className="r">{signed(change(now.received, before.received))}</td>
            <td className="r">{now.resolved}</td>
            <td className="r">{duration(now.avgResolutionMinutes)}</td>
          </tr>
        </tbody>
      </table>
    ) : (
      <p className="empty">Aucune demande sur cette période.</p>
    ),
  });

  const otherName = (name: string | null) => (
    <>
      {name} <span className="tag">Hors liste</span>
    </>
  );
  sections.push({
    title: "Problèmes signalés",
    body: problems.ranked.length ? (
      <>
        <table>
          <thead>
            <tr>
              <th className="r">N°</th>
              <th>Problème</th>
              <th>Service</th>
              <th className="r">Demandes</th>
              <th className="r">Part</th>
            </tr>
          </thead>
          <tbody>
            {problems.ranked.map((c, i) => (
              <tr key={c.key}>
                <td className="r">{i + 1}</td>
                <td>{c.category === OTHER_PROBLEM ? otherName(c.other_problem) : catalog.codeLabel(c.category)}</td>
                <td>{c.departments.map(departmentName).join(", ") || "—"}</td>
                <td className="r">{c.count}</td>
                <td className="r">{share(c.count, periodTickets.length)}</td>
              </tr>
            ))}
            {problems.listedRest > 0 && (
              <tr>
                <td />
                <td className="muted">Autres problèmes de la liste</td>
                <td className="muted">—</td>
                <td className="r">{problems.listedRest}</td>
                <td className="r">{share(problems.listedRest, periodTickets.length)}</td>
              </tr>
            )}
            {problems.othersRest.map((c) => (
              <tr key={c.key}>
                <td />
                <td>{otherName(c.other_problem)}</td>
                <td>{c.departments.map(departmentName).join(", ") || "—"}</td>
                <td className="r">{c.count}</td>
                <td className="r">{share(c.count, periodTickets.length)}</td>
              </tr>
            ))}
            <tr className="total">
              <td />
              <td>Total</td>
              <td />
              <td className="r">{periodTickets.length}</td>
              <td className="r">100 %</td>
            </tr>
          </tbody>
        </table>
        <p className="note">« Hors liste » : problème signalé sous « Autre », avec les mots de la réception ; il ne figure pas encore dans la liste de l’hôtel.</p>
      </>
    ) : (
      <p className="empty">Aucune demande sur cette période.</p>
    ),
  });

  if (roomRows) {
    sections.push({
      title: "Chambres les plus concernées",
      body: roomRows.listed.length ? (
        <>
          <table>
            <thead>
              <tr>
                <th>Chambre</th>
                <th className="nw">Étage · Bloc</th>
                <th className="r">Demandes</th>
                <th className="r">Résolues</th>
                <th className="r">Ouvertes</th>
                <th className="r nw">Délai moyen</th>
                <th className="nw">Heure de pointe</th>
                <th>Problème principal</th>
              </tr>
            </thead>
            <tbody>
              {roomRows.listed.map(({ room, s }) => {
                const top = s.topProblems[0];
                return (
                  <tr key={room.id}>
                    <td>{room.room_number}</td>
                    <td className="nw">{place(room, blocks.label)}</td>
                    <td className="r">{s.totalTickets}</td>
                    <td className="r">{s.resolvedTickets}</td>
                    <td className="r">{s.openTickets}</td>
                    <td className="r nw">{duration(s.avgResolutionMinutes)}</td>
                    <td className="nw">{s.rushHour ? s.rushHour.hourRange : "—"}</td>
                    <td>{top ? `${catalog.label(top)} (${top.count})` : "—"}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <p className="note">
            {roomRows.concerned > roomRows.listed.length
              ? `Les ${roomRows.listed.length} chambres ayant reçu le plus de demandes, sur ${roomRows.concerned} concernées.`
              : `Les ${roomRows.concerned} chambres concernées.`}{" "}
            « — » : aucune demande résolue, ou aucun pic.
          </p>
        </>
      ) : (
        <p className="empty">Aucune chambre avec des demandes sur cette période.</p>
      ),
    });
  }

  if (headcount) {
    const onShift = headcount.reduce((n, r) => n + r.values.onShift, 0);
    const offShift = headcount.reduce((n, r) => n + r.values.offShift, 0);
    sections.push({
      title: "Effectif par service",
      body: headcount.length ? (
        <>
          <table>
            <thead>
              <tr>
                <th>Service</th>
                <th className="r">En service</th>
                <th className="r">Hors service</th>
                <th className="r">Total</th>
              </tr>
            </thead>
            <tbody>
              {headcount.map((r) => (
                <tr key={r.label}>
                  <td>{r.label}</td>
                  <td className="r">{r.values.onShift}</td>
                  <td className="r">{r.values.offShift}</td>
                  <td className="r">{r.values.onShift + r.values.offShift}</td>
                </tr>
              ))}
              <tr className="total">
                <td>Total</td>
                <td className="r">{onShift}</td>
                <td className="r">{offShift}</td>
                <td className="r">{onShift + offShift}</td>
              </tr>
            </tbody>
          </table>
          <p className="note">
            Au moment de l’export, pas sur la période. {headcount.length} services pourvus sur {departments.length}.
          </p>
        </>
      ) : (
        <p className="empty">Aucun employé pour l’instant.</p>
      ),
    });
  }

  return (
    <article className="print-report hidden print:block">
      {/* the footer of every printed page (the rest of @page report is in app/globals.css) */}
      <style>{`@page report { @bottom-left { content: "${APP_NAME} · Rapport d’analyse des demandes"; font-size: 7.5pt; color: #666; } }`}</style>
      <header>
        <p className="hotel">
          <HotelLogo hotel={hotel} className="logo" />
          {hotel.name}
        </p>
        <h1>Rapport d’analyse des demandes</h1>
        <dl>
          <dt>Période</dt>
          <dd>
            du {formatDay(period.from)} au {formatDay(period.to)} ({period.days.length} jours)
          </dd>
          <dt>Exporté par</dt>
          <dd>{exportedBy}</dd>
          <dt>Comparée à</dt>
          <dd>
            du {formatDay(period.prevFrom)} au {formatDay(period.prevTo)}
          </dd>
          <dt>Exporté le</dt>
          <dd>{exportedAt ? `${exportedAt} (heure de l’hôtel)` : "—"}</dd>
        </dl>
      </header>

      {sections.map((s, i) => (
        <section key={s.title}>
          <h2>
            <span>{i + 1}.</span>
            {s.title}
          </h2>
          {s.body}
        </section>
      ))}

      <div className="sign">
        <p>Visa</p>
        <p>Date</p>
      </div>
    </article>
  );
}

/** A small grey column chart for paper: values, the max and its half as guides, sparse labels. */
function Bars({ values, labels }: { values: number[]; labels: string[] }) {
  const W = 330, H = 110, L = 22, B = 14, T = 6;
  const max = Math.max(1, ...values);
  const w = (W - L) / values.length;
  const y = (v: number) => H - B - (H - B - T) * (v / max);
  return (
    <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={values.join(", ")}>
      {[0.5, 1].map((f) => (
        <g key={f}>
          <line x1={L} y1={y(max * f)} x2={W} y2={y(max * f)} stroke="#ccc" strokeWidth={0.4} strokeDasharray="2 2" />
          <text x={L - 3} y={y(max * f) + 2} textAnchor="end">
            {Math.round(max * f)}
          </text>
        </g>
      ))}
      <line x1={L} y1={H - B} x2={W} y2={H - B} stroke="#111" strokeWidth={0.6} />
      {values.map((v, i) => (
        <g key={i}>
          {v > 0 && <rect x={L + i * w + w * 0.15} y={y(v)} width={w * 0.7} height={H - B - y(v)} fill="#555" />}
          {labels[i] && (
            <text x={L + i * w + w / 2} y={H - 4} textAnchor="middle">
              {labels[i]}
            </text>
          )}
        </g>
      ))}
    </svg>
  );
}
