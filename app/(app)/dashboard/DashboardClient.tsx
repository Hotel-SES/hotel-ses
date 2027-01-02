"use client";

import { useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ArrowRightLeft, ChevronRight, ConciergeBell, MessageSquareWarning, Wrench } from "lucide-react";
import type { HotelRoom, Reclamation } from "@/utils/roomsData";
import { useQuickDispatch } from "@/components/app/QuickDispatch";
import { Button } from "@/components/ui/button";
import { Kpi, KpiGrid } from "@/components/features/Kpi";
import { CardGrid, Figure, Figures, Line, Lines, Section, SummaryLine } from "@/components/features/PageParts";
import { DeadlineBadge } from "@/components/features/DeadlineBadge";
import { RequestCard } from "@/components/features/RequestCard";
import { useServices } from "@/components/app/HotelLists";
import { ButtonLink } from "@/components/ui/button-link";
import { RequestLine } from "@/components/features/RequestLine";
import { useDelogement } from "@/components/features/room/Delogement";
import { formatTime } from "@/lib/datetime";
import type { RoomMove } from "@/lib/room-moves";
import { useHotelState } from "@/hooks/useHotelState";
import type { Role } from "@/lib/roles";
import { ALL_KINDS, KIND_ORDER, REQUEST_KINDS, type RequestKind } from "@/lib/request-kinds";
import { byUrgency, isOpenTicket, minutesLate } from "@/lib/tickets";
import { useNow } from "@/hooks/useNow";
import { cn } from "@/lib/utils";
import { roomStatusCounts } from "@/lib/rooms";
import { percent, plural } from "@/lib/format";

const LATE_CARDS = 3;

export function DashboardClient({ role, rooms, tickets, moves }: { role: Role; rooms: HotelRoom[]; tickets: Reclamation[]; moves: RoomMove[] }) {
  const router = useRouter();
  const p = useHotelState({ rooms, reclamations: tickets });
  const serviceName = useServices().name;

  const counts = useMemo(() => roomStatusCounts(p.liveRooms), [p.liveRooms]);
  const now = useNow();
  const late = useMemo(() => p.tickets.filter((t) => minutesLate(t, now) != null).sort(byUrgency), [p.tickets, now]);
  const services = useMemo(() => {
    const open = new Map<string, Reclamation[]>();
    for (const t of p.tickets.filter(isOpenTicket)) open.set(t.department, [...(open.get(t.department) ?? []), t]);
    const lateness = (t: Reclamation) => minutesLate(t, now) ?? -1;
    return [...open].map(([code, list]) => ({ code, count: list.length, worst: list.reduce((a, b) => (lateness(b) > lateness(a) ? b : a)) })).sort((a, b) => b.count - a.count);
  }, [p.tickets, now]);
  const go = (href: string) => () => router.push(href);
  const openRequest = (t: Reclamation) => router.push(`/requests/${t.id}`, { scroll: false });

  if (role === "reception") return <FrontDesk p={p} counts={counts} late={late} moves={moves} go={go} onOpen={openRequest} />;

  return (
    <>
      <SummaryLine>
        {plural(p.openCount, "ouverte")}
        {late.length > 0 && <span className="text-danger"> · {late.length} en retard</span>}
        {` · ${percent(counts.occupied, p.liveRooms.length)} d’occupation`}
      </SummaryLine>

      <Section title="En retard" count={late.length || undefined}>
        {late.length ? (
          <CardGrid className="max-xl:[&>li:nth-child(n+3)]:hidden">
            {late.slice(0, LATE_CARDS).map((t) => (
              <RequestCard key={t.id} ticket={t} onOpen={openRequest} person={t.assigned_to?.full_name ?? "À prendre"} />
            ))}
          </CardGrid>
        ) : (
          <p className="text-sm text-fg-muted">Rien en retard.</p>
        )}
        {late.length > 2 && (
          <ButtonLink href="/requests" variant="ghost" size="touch" className={cn("-ml-3 mt-1", late.length <= LATE_CARDS && "xl:hidden")}>
            Voir les {late.length}
            <ChevronRight className="size-4" aria-hidden />
          </ButtonLink>
        )}
      </Section>

      <Section title="Chambres" count={p.liveRooms.length}>
        <Figures>
          <Figure value={counts.vacantClean} label="Prêtes" tone="success" href="/rooms?status=VACANT_CLEAN" />
          <Figure value={counts.occupied} label="Occupées" href="/rooms?status=OCCUPIED" />
          <Figure value={counts.inCleaning} label="En nettoyage" tone={counts.inCleaning ? "warning" : "neutral"} href="/rooms?status=IN_CLEANING" />
          <Figure value={counts.dirty} label="À nettoyer" tone={counts.dirty ? "danger" : "neutral"} href="/rooms?status=DIRTY" />
        </Figures>
        <OutOfServiceLine count={counts.outOfService} />
      </Section>

      {services.length > 0 && (
        <Section title="Par service">
          <Lines>
            {services.map((s) => (
              <Line key={s.code} title={serviceName(s.code)} detail={plural(s.count, "ouverte")} trailing={<DeadlineBadge ticket={s.worst} />} chevron href={`/requests?service=${s.code}`} />
            ))}
          </Lines>
        </Section>
      )}
    </>
  );
}

function OutOfServiceLine({ count }: { count: number }) {
  if (!count) return null;
  return (
    <Lines>
      <Line title={`${plural(count, "chambre")} hors service`} detail="À ne pas donner à un client" href="/rooms?status=OUT_OF_SERVICE" chevron />
    </Lines>
  );
}

const TILES: Record<RequestKind, { icon: ReactNode; tone: string }> = {
  complaint: { icon: <MessageSquareWarning aria-hidden />, tone: "bg-warning-subtle text-warning" },
  intervention: { icon: <Wrench aria-hidden />, tone: "bg-special-subtle text-special" },
  demand: { icon: <ConciergeBell aria-hidden />, tone: "bg-success-subtle text-success" },
};
const LATE_SHOWN = 5;

function CreateTile({ icon, tone, label, hint, onClick }: { icon: ReactNode; tone: string; label: string; hint: string; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="focus-ring flex min-h-20 items-center gap-3.5 rounded-xl border border-border bg-surface p-3.5 text-left shadow-card transition-colors hover:border-border-hover hover:bg-surface-hover"
    >
      <span className={cn("grid size-12 shrink-0 place-items-center rounded-xl [&>svg]:size-6", tone)}>{icon}</span>
      <span className="min-w-0 flex-1">
        <span className="block text-lg font-semibold tracking-tight">{label}</span>
        <span className="block text-sm text-fg-muted">{hint}</span>
      </span>
      <ChevronRight className="size-5 shrink-0 text-fg-muted" aria-hidden />
    </button>
  );
}

function FrontDesk({
  p,
  counts,
  late,
  moves,
  go,
  onOpen,
}: {
  p: ReturnType<typeof useHotelState>;
  counts: ReturnType<typeof roomStatusCounts>;
  late: Reclamation[];
  moves: RoomMove[];
  go: (href: string) => () => void;
  onOpen: (ticket: Reclamation) => void;
}) {
  const quick = useQuickDispatch();
  const openMove = useDelogement();
  const [all, setAll] = useState(false);
  return (
    <>
      {quick && (
        <section aria-labelledby="create-title" data-tour="fab">
          <h2 id="create-title" className="mb-2 text-base font-semibold tracking-tight">
            Créer
          </h2>
          <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
          {KIND_ORDER.map((kind) => (
            <CreateTile key={kind} {...TILES[kind]} label={REQUEST_KINDS[kind].label} hint={REQUEST_KINDS[kind].hint} onClick={() => quick.openDispatch(kind)} />
          ))}
          {openMove && <CreateTile icon={<ArrowRightLeft aria-hidden />} tone="bg-surface-raised text-fg" label="Délogement" hint="Changer un client de chambre" onClick={() => openMove()} />}
          </div>
        </section>
      )}

      <section aria-label="En retard">
        <h2 className="mb-1 text-base font-semibold tracking-tight">
          En retard {late.length > 0 && <span className="text-danger tabular-nums">({late.length})</span>}
        </h2>
        {late.length ? (
          <ul className="divide-y divide-border">
            {(all ? late : late.slice(0, LATE_SHOWN)).map((t) => (
              <RequestLine key={t.id} ticket={t} onOpen={onOpen} showKind />
            ))}
          </ul>
        ) : (
          <p className="py-3 text-sm text-fg-muted">Rien en retard.</p>
        )}
        {!all && late.length > LATE_SHOWN && (
          <Button size="lg" variant="outline" className="mt-2 w-full justify-center sm:w-auto" onClick={() => setAll(true)}>
            Tout afficher
          </Button>
        )}
      </section>

      {moves.length > 0 && (
        <Section title="Délogements du jour" count={moves.length}>
          <Lines>
            {moves.map((m) => (
              <Line
                key={m.id}
                href={`/rooms/${m.to.room_number}`}
                title={`${m.from.room_number} vers ${m.to.room_number}`}
                detail={
                  <>
                    <span className="block break-words">{m.cause}</span>
                    {!m.was_used && <span className="block">Non utilisée</span>}
                  </>
                }
                trailing={<span className="shrink-0 text-sm tabular-nums text-fg-muted">{formatTime(m.moved_at)}</span>}
              />
            ))}
          </Lines>
        </Section>
      )}

      <OutOfServiceLine count={counts.outOfService} />
      <KpiGrid>
        <Kpi label="Libres et propres" value={counts.vacantClean} hint="Prêtes pour l’arrivée" tone="success" onClick={go("/rooms?status=VACANT_CLEAN")} />
        <Kpi label="À nettoyer" value={counts.dirty} hint="En attente de la gouvernance" tone={counts.dirty ? "danger" : "neutral"} onClick={go("/rooms?status=DIRTY")} />
        <Kpi className="max-sm:hidden" label="Occupées" value={counts.occupied} hint={`${percent(counts.occupied, p.liveRooms.length)} sur ${plural(p.liveRooms.length, "chambre")}`} onClick={go("/rooms?status=OCCUPIED")} />
        <Kpi className="max-sm:hidden" label="Problèmes ouverts" value={p.openCount} hint={ALL_KINDS} onClick={go("/requests")} />
      </KpiGrid>
    </>
  );
}
