"use client";

import type { ReactNode } from "react";
import { useHotel } from "@/components/app/HotelLists";
import { HotelLogo } from "@/components/app/HotelLogo";
import { usePrintReport } from "@/components/features/PrintReport";
import { APP_NAME } from "@/lib/brand";
import { formatDay } from "@/lib/calendar";
import { formatDateTime } from "@/lib/datetime";
import type { FloorReportContent, ReportedObject } from "@/lib/floor-report";
import { ROOM_TYPES, type RoomType } from "@/lib/room-types";

const padded = (rows: string[][], columns: number, atLeast: number) => [...rows, ...Array.from({ length: Math.max(0, atLeast - rows.length) }, () => Array<string>(columns).fill(""))];

export function ReportPaper({ day, content, objects, signed }: { day: string; content: FloorReportContent; objects: readonly ReportedObject[]; signed: { name: string | null; at: string } | null }) {
  const hotel = useHotel();
  usePrintReport(`Rapport étages ${day}`);
  return (
    <article className="floor-paper hidden print:block">
      <header>
        <div className="hotel">
          <HotelLogo hotel={hotel} className="logo" />
          <p>{hotel.name}</p>
        </div>
        <h1>Rapport étages pour les besoins de la réception</h1>
        <p className="reference">{hotel.floor_report_reference}</p>
      </header>
      <p className="date">
        {hotel.city && `${hotel.city} le `}
        <b>{formatDay(day)}</b>
      </p>

      <Ready type="DOUBLE" rooms={content.ready.DOUBLE} />
      <div className="two">
        <Ready type="TRIPLE" rooms={content.ready.TRIPLE} />
        <Ready type="QUADRUPLE" rooms={content.ready.QUADRUPLE} />
      </div>
      <div className="two">
        <Block title="Chambres tardives">
          <Table heads={["Chambre", "Jusqu’à"]} rows={padded(content.late.map((l) => [l.room, l.until]), 2, 3)} bold={1} />
        </Block>
        <Block title="Day use">
          <Table heads={["Chambre", "De", "À"]} rows={padded(content.dayUse.map((d) => [d.room, d.from, d.to]), 3, 3)} bold={1} />
        </Block>
      </div>
      <Block title="Chambres douche (dépannage)">
        <Table heads={["Chambre du client", "Chambre douche", "De", "À"]} rows={padded(content.showers.map((s) => [s.guest, s.shower, s.from, s.to]), 4, 3)} bold={2} />
      </Block>
      <dl>
        <Line label="Carte rouge (ne pas déranger)" value={content.redCard.join(", ")} />
        <Line label="Refuse le service" value={content.refused.join(", ")} />
        <Line label="Nombres de passes" value={content.passes} />
        <Line label="Numéros offices linge, draps, oreillettes, produits d’entretien, éponge, couvertures" value={content.linen} />
        <Line label="Numéros offices lit supp, côte bébé, matelas" value={content.bedding} />
      </dl>
      <Block title="Objets trouvés">
        <Table heads={["Objet", "Trouvé où", "Laissé où"]} rows={padded(objects.map((o) => [o.object, o.found, o.left]), 3, 2)} />
      </Block>
      <footer>
        <p>{signed ? `Signé dans ${APP_NAME}${signed.name ? ` par ${signed.name}` : ""}, le ${formatDateTime(signed.at)}` : "Brouillon, pas encore signé"}</p>
        <p className="signature">Signature de la gouvernante</p>
      </footer>
    </article>
  );
}

function Ready({ type, rooms }: { type: RoomType; rooms: readonly string[] }) {
  const { slots, ready } = ROOM_TYPES[type];
  const boxes = Math.ceil(Math.max(slots, rooms.length) / slots) * slots;
  return (
    <Block title={`${Math.max(slots, rooms.length)} ${ready}`}>
      <div className="boxes" style={{ gridTemplateColumns: `repeat(${slots}, minmax(0, 1fr))` }}>
        {Array.from({ length: boxes }, (_, i) => (
          <span key={i}>{rooms[i]}</span>
        ))}
      </div>
    </Block>
  );
}

function Block({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section>
      <h2>{title}</h2>
      {children}
    </section>
  );
}

function Table({ heads, rows, bold = 0 }: { heads: string[]; rows: string[][]; bold?: number }) {
  return (
    <table>
      <thead>
        <tr>
          {heads.map((h) => (
            <th key={h}>{h}</th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((row, i) => (
          <tr key={i}>
            {row.map((cell, n) => (
              <td key={n}>{n < bold ? <b>{cell}</b> : cell}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const Line = ({ label, value }: { label: string; value: string }) => (
  <div>
    <dt>{label} :</dt>
    <dd>{value}</dd>
  </div>
);
