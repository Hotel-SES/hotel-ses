"use client";

import { useState, type ReactNode } from "react";
import { CircleCheck, History, Pencil, Printer } from "lucide-react";
import { ReturnSheet } from "@/components/features/lost-items/ReturnSheet";
import { PageStack } from "@/components/features/Panel";
import { Button } from "@/components/ui/button";
import { formatLongDay } from "@/lib/calendar";
import { formatTime } from "@/lib/datetime";
import type { FloorReport } from "@/lib/floor-report";
import type { LostItem } from "@/lib/lost-items";
import { ROOM_TYPES, ROOM_TYPE_ORDER } from "@/lib/room-types";
import { cn } from "@/lib/utils";
import { ReportPaper } from "./ReportPaper";

const NONE = <p className="text-sm text-fg-muted">Aucune</p>;

export function ReportView({ versions, items, mayReturn, onCorrect, onPast }: { versions: readonly FloorReport[]; items: readonly LostItem[]; mayReturn: boolean; onCorrect?: () => void; onPast: () => void }) {
  const [picked, setPicked] = useState<number | null>(null);
  const [returning, setReturning] = useState<LostItem | null>(null);
  const report = versions.find((v) => v.version === picked) ?? versions[0];
  const { content } = report;
  const old = report !== versions[0];

  return (
    <>
      <ReportPaper day={report.day} content={content} objects={report.objects} signed={{ name: report.signed_name, at: report.signed_at! }} />
      <PageStack className="print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-lg font-semibold tracking-tight">Rapport étages du {formatLongDay(report.day)}</h2>
            <p className={cn("mt-0.5 flex items-center gap-1.5 text-sm", old ? "text-warning" : "text-success")}>
              <CircleCheck className="size-4 shrink-0" aria-hidden />
              <span>
                {old && "Ancienne version, remplacée. "}Signé{report.signed_name && ` par ${report.signed_name}`} à {formatTime(report.signed_at!)}
              </span>
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="touch" onClick={onPast} leftIcon={<History className="size-4" aria-hidden />}>
              Rapports passés
            </Button>
            {onCorrect && (
              <Button variant="outline" size="touch" onClick={onCorrect} leftIcon={<Pencil className="size-4" aria-hidden />}>
                Corriger
              </Button>
            )}
            <Button size="touch" onClick={() => window.print()} leftIcon={<Printer className="size-4" aria-hidden />}>
              Imprimer
            </Button>
          </div>
        </div>

        {versions.length > 1 && (
          <div role="group" aria-label="Versions du rapport" className="flex flex-wrap gap-2">
            {versions.map((v) => (
              <Button key={v.version} variant={v === report ? "secondary" : "ghost"} size="touch" aria-pressed={v === report} onClick={() => setPicked(v.version)}>
                Version {v.version}, {formatTime(v.signed_at!)}
              </Button>
            ))}
          </div>
        )}

        <Box title="Chambres prêtes">
          <dl className="flex flex-col gap-2.5">
            {ROOM_TYPE_ORDER.map((type) => (
              <div key={type} className="flex items-baseline gap-4">
                <dt className="w-24 shrink-0 text-sm text-fg-muted">{ROOM_TYPES[type].many}</dt>
                <dd className="flex flex-wrap gap-x-5 gap-y-1 text-xl font-semibold tabular-nums tracking-tight sm:text-2xl">{content.ready[type].length ? content.ready[type].map((n) => <span key={n}>{n}</span>) : NONE}</dd>
              </div>
            ))}
          </dl>
        </Box>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <Box title="Chambres tardives">{content.late.length ? content.late.map((l) => <Row key={l.room} room={l.room} text={`jusqu’à ${l.until}`} />) : NONE}</Box>
          <Box title="Day use">{content.dayUse.length ? content.dayUse.map((d, i) => <Row key={i} room={d.room} text={`de ${d.from} à ${d.to}`} />) : NONE}</Box>
          <Box title="Chambres douche">{content.showers.length ? content.showers.map((s, i) => <Row key={i} room={`${s.guest} → ${s.shower}`} text={`de ${s.from} à ${s.to}`} />) : NONE}</Box>
          <Box title="Carte rouge">{content.redCard.length ? <Numbers rooms={content.redCard} /> : NONE}</Box>
          <Box title="Refuse le service">{content.refused.length ? <Numbers rooms={content.refused} /> : NONE}</Box>
          <Box title="Offices et passes">
            <Line label="Passes" value={content.passes} />
            <Line label="Linge, draps, produits d’entretien" value={content.linen} />
            <Line label="Lit supp, côte bébé, matelas" value={content.bedding} />
          </Box>
        </div>

        <Box title="Objets trouvés">
          {report.objects.length ? (
            <ul className="divide-y divide-border">
              {report.objects.map((o) => {
                const live = items.find((i) => i.id === o.id);
                return (
                  <li key={o.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 py-2 first:pt-0 last:pb-0">
                    <p className="min-w-0 flex-1 basis-56 text-sm">
                      <span className="block font-semibold">{o.object}</span>
                      <span className="block text-fg-secondary">
                        Trouvé : {o.found}. Laissé : {o.left}.
                      </span>
                    </p>
                    {live?.returned_at ? (
                      <span className="text-sm text-success">Remis à {live.returned_to}</span>
                    ) : (
                      live &&
                      mayReturn && (
                        <Button variant="outline" size="touch" onClick={() => setReturning(live)} aria-label={`Rendre au client : ${o.object}`}>
                          Rendre au client
                        </Button>
                      )
                    )}
                  </li>
                );
              })}
            </ul>
          ) : (
            <p className="text-sm text-fg-muted">Aucun</p>
          )}
        </Box>
      </PageStack>
      {returning && <ReturnSheet item={returning} onClose={() => setReturning(null)} />}
    </>
  );
}

export function Box({ title, children }: { title: ReactNode; children: ReactNode }) {
  return (
    <section aria-label={typeof title === "string" ? title : undefined} className="min-w-0 rounded-xl border border-border bg-surface px-4 py-3.5 shadow-card">
      <h3 className="mb-2 text-sm font-semibold">{title}</h3>
      {children}
    </section>
  );
}

const Row = ({ room, text }: { room: string; text: string }) => (
  <p className="flex flex-wrap gap-x-3 py-0.5 tabular-nums">
    <span className="font-semibold">{room}</span>
    <span>{text}</span>
  </p>
);

const Numbers = ({ rooms }: { rooms: readonly string[] }) => <p className="font-semibold tabular-nums">{rooms.join(", ")}</p>;

const Line = ({ label, value }: { label: string; value: string }) => (
  <p className="py-0.5 text-sm">
    <span className="text-fg-muted">{label} :</span> <b className="font-semibold">{value || "—"}</b>
  </p>
);
