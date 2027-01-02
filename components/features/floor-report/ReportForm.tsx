"use client";

import { useState, type ReactNode } from "react";
import { ArrowRight, History, Plus, Printer, Signature, Undo2, X } from "lucide-react";
import { signFloorReport } from "@/app/floor-report-actions";
import { Section, SummaryLine } from "@/components/features/PageParts";
import { Field, TextInput } from "@/components/features/Forms";
import { LostItemSheet } from "@/components/features/lost-items/LostItemSheet";
import { LostItemSummary } from "@/components/features/lost-items/LostItemSummary";
import { Button } from "@/components/ui/button";
import { useActions } from "@/hooks/useActions";
import { formatDayTitle } from "@/lib/calendar";
import { formatTime } from "@/lib/datetime";
import { FLOOR_REPORT_TEXT_MAX, type FloorReport, type FloorReportContent } from "@/lib/floor-report";
import type { LostItem } from "@/lib/lost-items";
import { ROOM_TYPES, ROOM_TYPE_ORDER, type RoomType } from "@/lib/room-types";
import type { HotelRoom } from "@/utils/roomsData";
import { ReadyRoomSheet } from "./ReadyRoomSheet";
import { ReportPaper } from "./ReportPaper";
import { DayUseSheet, LateSheet, RoomsSheet, ShowerSheet } from "./RowSheets";
import { useReportDraft } from "./useReportDraft";

type Open = { kind: "ready"; type: RoomType; at: number } | { kind: "late" | "dayUse" | "shower" | "redCard" | "refused" } | { kind: "object"; item?: LostItem };

const LINES = [
  { key: "passes", label: "Nombres de passes" },
  { key: "linen", label: "Offices linge, draps, oreillettes, produits d’entretien, éponge, couvertures" },
  { key: "bedding", label: "Offices lit supp, côte bébé, matelas" },
] as const;

export function ReportForm({
  day,
  initial,
  savedAt,
  corrects,
  rooms,
  items,
  onStale,
  onSigned,
  onDrop,
  onPast,
}: {
  day: string;
  initial: FloorReportContent;
  savedAt: string | null;
  corrects: FloorReport | null;
  rooms: readonly HotelRoom[];
  items: readonly LostItem[];
  onStale: (problem: string) => void;
  onSigned: () => void;
  onDrop: () => void;
  onPast: () => void;
}) {
  const { content, state, change, save, forget, seen } = useReportDraft({ day, initial, savedAt, onStale });
  const { run, refused, flash, isPending } = useActions();
  const [open, setOpen] = useState<Open | null>(null);
  const close = () => setOpen(null);
  const add = <K extends "late" | "dayUse" | "showers">(key: K, row: FloorReportContent[K][number], by: (row: FloorReportContent[K][number]) => string) => {
    change({ [key]: [...content[key], row].sort((a, b) => by(a).localeCompare(by(b))) });
    close();
  };
  const without = <K extends "late" | "dayUse" | "showers" | "redCard" | "refused">(key: K, at: number) => change({ [key]: content[key].filter((_, i) => i !== at) });
  const addRooms = (key: "redCard" | "refused", numbers: string[]) => {
    change({ [key]: [...new Set([...content[key], ...numbers])] });
    close();
  };
  const pick = (type: RoomType, at: number, number: string | null) => {
    const list = [...content.ready[type]];
    if (number === null) list.splice(at, 1);
    else list[Math.min(at, list.length)] = number;
    change({ ready: { ...content.ready, [type]: list } });
    close();
  };

  const sign = () =>
    run(async () => {
      if (!(await save())) return;
      const res = await signFloorReport(day, content, seen.current);
      if (!res.success) {
        if ("stale" in res) onStale(res.error);
        else refused(res, res.error || "Le rapport n’a pas été signé.");
        return;
      }
      flash("success", "Rapport signé et envoyé à la réception.");
      onSigned();
    });

  const status = state.kind === "saving" ? "Enregistrement…" : state.kind === "saved" ? `Brouillon enregistré à ${formatTime(state.at)}.` : state.kind === "failed" ? `Brouillon non enregistré : ${state.problem}` : "";

  return (
    <>
      <ReportPaper day={day} content={content} objects={items.map((i) => ({ id: i.id, object: i.object, found: i.found_where, left: i.left_where }))} signed={null} />
      <div className="flex flex-col gap-6 print:hidden">
        <div>
          <SummaryLine
            action={
              <Button variant="outline" size="touch" onClick={onPast} leftIcon={<History className="size-4" aria-hidden />}>
                Rapports passés
              </Button>
            }
          >
            <span className="text-lg font-semibold tracking-tight text-fg">{formatDayTitle(day)}</span>
          </SummaryLine>
          <p role="status" className={state.kind === "failed" ? "text-sm text-danger" : "text-sm text-fg-muted"}>
            {status} {corrects ? `La réception lit encore le rapport signé à ${formatTime(corrects.signed_at!)}.` : "La réception le verra une fois signé."}
            {state.kind === "failed" && (
              <button type="button" onClick={() => void save()} className="focus-ring ml-1 rounded font-medium underline underline-offset-2">
                Réessayer
              </button>
            )}
          </p>
        </div>

        <Section title="Chambres prêtes">
          <div className="grid gap-4 lg:grid-cols-3">
            {ROOM_TYPE_ORDER.map((type) => {
              const { many, slots } = ROOM_TYPES[type];
              const list = content.ready[type];
              const boxes = Math.max(slots, list.length + 1);
              return (
                <div key={type} className="min-w-0">
                  <p className="mb-1.5 flex justify-between text-sm">
                    <span className="font-medium">{many}</span>
                    <span className="tabular-nums text-fg-muted">
                      {list.length} sur {Math.max(slots, list.length)}
                    </span>
                  </p>
                  <div className={slots === 5 ? "grid grid-cols-5 gap-2" : "grid grid-cols-3 gap-2"}>
                    {Array.from({ length: boxes }, (_, i) =>
                      list[i] ? (
                        <button key={i} type="button" onClick={() => setOpen({ kind: "ready", type, at: i })} aria-label={`Chambre ${list[i]}, modifier`} className="focus-ring h-13 rounded-xl border border-brand bg-surface text-base font-semibold tabular-nums hover:bg-surface-hover">
                          {list[i]}
                        </button>
                      ) : (
                        <button key={i} type="button" onClick={() => setOpen({ kind: "ready", type, at: i })} aria-label={`Ajouter aux ${many.toLowerCase()} prêtes`} className="focus-ring grid h-13 place-items-center rounded-xl border border-dashed border-border-strong text-fg-muted hover:bg-surface-hover">
                          <Plus className="size-5" aria-hidden />
                        </button>
                      )
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </Section>

        <div className="grid items-start gap-6 lg:grid-cols-3">
          <Rows title="Chambres tardives" addLabel="Ajouter une chambre" onAdd={() => setOpen({ kind: "late" })}>
            {content.late.map((l, i) => (
              <Row key={l.room} label={`la ${l.room}`} onRemove={() => without("late", i)}>
                <b>{l.room}</b> jusqu’à {l.until}
              </Row>
            ))}
          </Rows>
          <Rows title="Day use" addLabel="Ajouter une chambre" onAdd={() => setOpen({ kind: "dayUse" })}>
            {content.dayUse.map((d, i) => (
              <Row key={`${d.room}-${d.from}-${i}`} label={`la ${d.room}`} onRemove={() => without("dayUse", i)}>
                <b>{d.room}</b> de {d.from} à {d.to}
              </Row>
            ))}
          </Rows>
          <Rows title="Chambres douche" addLabel="Ajouter une chambre douche" onAdd={() => setOpen({ kind: "shower" })}>
            {content.showers.map((s, i) => (
              <Row key={`${s.guest}-${s.shower}-${s.from}-${i}`} label={`${s.guest} vers ${s.shower}`} onRemove={() => without("showers", i)}>
                <b className="inline-flex items-center gap-1.5">
                  {s.guest} <ArrowRight className="size-4 text-fg-muted" aria-label="vers la" /> {s.shower}
                </b>{" "}
                <span className="inline-block">
                  de {s.from} à {s.to}
                </span>
              </Row>
            ))}
          </Rows>
        </div>

        <div className="grid items-start gap-6 lg:grid-cols-3">
          <Chips title="Carte rouge" note="Ne pas déranger" rooms={content.redCard} onAdd={() => setOpen({ kind: "redCard" })} onRemove={(i) => without("redCard", i)} />
          <Chips title="Refuse le service" rooms={content.refused} onAdd={() => setOpen({ kind: "refused" })} onRemove={(i) => without("refused", i)} />
        </div>

        <Section title="Offices et passes">
          <div className="grid items-end gap-4 lg:grid-cols-3">
            {LINES.map(({ key, label }) => (
              <Field key={key} label={label} htmlFor={`report-${key}`}>
                <TextInput id={`report-${key}`} autoComplete="off" maxLength={FLOOR_REPORT_TEXT_MAX} value={content[key]} onChange={(e) => change({ [key]: e.target.value })} />
              </Field>
            ))}
          </div>
        </Section>

        <Section title="Objets trouvés" count={items.length || undefined}>
          <div className="flex flex-col gap-3">
            {items.length > 0 && (
              <ul className="grid gap-3 lg:grid-cols-3">
                {items.map((item) => (
                  <li key={item.id}>
                    <button type="button" onClick={() => setOpen({ kind: "object", item })} aria-label={`Modifier : ${item.object}`} className="focus-ring block w-full rounded-xl border border-border bg-surface p-3 text-left shadow-card hover:bg-surface-hover">
                      <LostItemSummary item={item} />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <Button variant="outline" size="lg" className="w-full justify-center text-sm lg:w-auto lg:self-start" onClick={() => setOpen({ kind: "object" })} leftIcon={<Plus className="size-4" aria-hidden />}>
              Ajouter un objet
            </Button>
          </div>
        </Section>

        <div className="flex flex-col gap-2 border-t border-border pt-4 sm:flex-row sm:justify-end">
          {corrects && (
            <Button variant="ghost" size="lg" className="justify-center text-sm sm:mr-auto" disabled={isPending} onClick={() => void forget().then(onDrop)} leftIcon={<Undo2 className="size-4" aria-hidden />}>
              Abandonner la correction
            </Button>
          )}
          <div className="flex gap-2">
            <Button variant="outline" size="lg" className="justify-center px-4 text-sm" onClick={() => window.print()} leftIcon={<Printer className="size-4" aria-hidden />}>
              Imprimer
            </Button>
            <Button size="lg" className="flex-1 justify-center px-4 text-sm" isLoading={isPending} loadingText="Envoi" onClick={sign} leftIcon={<Signature className="size-4" aria-hidden />}>
              Signer et envoyer
            </Button>
          </div>
        </div>
      </div>

      {open?.kind === "ready" && <ReadyRoomSheet type={open.type} current={content.ready[open.type][open.at] ?? null} rooms={rooms} content={content} onPick={(number) => pick(open.type, open.at, number)} onClose={close} />}
      {open?.kind === "late" && <LateSheet rooms={rooms} taken={content.late.map((l) => l.room)} onAdd={(row) => add("late", row, (r) => (r as typeof row).until)} onClose={close} />}
      {open?.kind === "dayUse" && <DayUseSheet rooms={rooms} onAdd={(row) => add("dayUse", row, (r) => (r as typeof row).from)} onClose={close} />}
      {open?.kind === "shower" && <ShowerSheet rooms={rooms} onAdd={(row) => add("showers", row, (r) => (r as typeof row).from)} onClose={close} />}
      {open?.kind === "redCard" && <RoomsSheet title="Carte rouge" rooms={rooms} onAdd={(numbers) => addRooms("redCard", numbers)} onClose={close} />}
      {open?.kind === "refused" && <RoomsSheet title="Refuse le service" rooms={rooms} onAdd={(numbers) => addRooms("refused", numbers)} onClose={close} />}
      {open?.kind === "object" && <LostItemSheet item={open.item} onClose={close} />}
    </>
  );
}

function Rows({ title, addLabel, onAdd, children }: { title: string; addLabel: string; onAdd: () => void; children: ReactNode }) {
  return (
    <Section title={title}>
      <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-surface shadow-card">
        {children}
        <li>
          <button type="button" onClick={onAdd} className="focus-ring flex min-h-12 w-full items-center justify-center gap-2 rounded-xl text-sm font-medium hover:bg-surface-hover">
            <Plus className="size-4" aria-hidden />
            {addLabel}
          </button>
        </li>
      </ul>
    </Section>
  );
}

function Row({ label, onRemove, children }: { label: string; onRemove: () => void; children: ReactNode }) {
  return (
    <li className="flex min-h-13 items-center gap-2 py-1.5 pl-4 pr-1.5">
      <span className="min-w-0 flex-1 text-sm tabular-nums [&_b]:mr-2 [&_b]:text-base [&_b]:font-semibold">{children}</span>
      <Button variant="ghost" size="icon" onClick={onRemove} aria-label={`Retirer ${label}`}>
        <X className="size-4" aria-hidden />
      </Button>
    </li>
  );
}

function Chips({ title, note, rooms, onAdd, onRemove }: { title: string; note?: string; rooms: readonly string[]; onAdd: () => void; onRemove: (at: number) => void }) {
  return (
    <Section title={title}>
      {note && <p className="-mt-2 mb-2 text-sm text-fg-muted">{note}</p>}
      <div className="flex flex-wrap gap-2">
        {rooms.map((number, i) => (
          <button key={number} type="button" onClick={() => onRemove(i)} aria-label={`Retirer la ${number}`} className="focus-ring inline-flex h-11 items-center gap-1.5 rounded-full border border-border bg-surface-raised px-3.5 font-semibold tabular-nums hover:bg-surface-hover">
            {number}
            <X className="size-3.5 text-fg-muted" aria-hidden />
          </button>
        ))}
        <button type="button" onClick={onAdd} className="focus-ring inline-flex h-11 items-center gap-1.5 rounded-full border border-dashed border-border-strong px-4 text-sm font-medium hover:bg-surface-hover">
          <Plus className="size-4" aria-hidden />
          Chambre
        </button>
      </div>
    </Section>
  );
}
