"use client";

import { useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { ChevronRight, ClipboardList, ConciergeBell, Hotel, MessageSquareWarning, Sparkles, Timer, TriangleAlert, Wrench } from "lucide-react";
import type { HotelRoom, Reclamation } from "@/utils/roomsData";
import { useQuickDispatch } from "@/components/app/QuickDispatch";
import { Button } from "@/components/ui/button";
import { Kpi, KpiGrid } from "@/components/features/Kpi";
import { Panel } from "@/components/features/Panel";
import { useTicketActions } from "@/components/features/TicketActions";
import { RoomStatusPanel } from "@/components/features/charts/RoomStatusChart";
import { TicketsByDepartmentChart } from "@/components/features/charts/TicketsByDepartmentChart";
import { RequestLine } from "@/components/features/RequestLine";
import { UrgentTicketsPanel } from "@/components/features/views/UrgentTicketsPanel";
import { useHotelState } from "@/hooks/useHotelState";
import { useTicketMutations } from "@/hooks/useTicketMutations";
import { can } from "@/lib/permissions";
import { useRights } from "@/components/app/RightsProvider";
import type { Role } from "@/lib/roles";
import { ALL_KINDS, KIND_ORDER, REQUEST_KINDS, type RequestKind } from "@/lib/request-kinds";
import { averageResolutionMinutes, byUrgency, isUrgentOpenTicket, minutesLate } from "@/lib/tickets";
import { useNow } from "@/hooks/useNow";
import { cn } from "@/lib/utils";
import { roomStatusCounts } from "@/lib/rooms";
import { formatMinutes, percent, plural } from "@/lib/format";

/**
 * Home page. Front desk (Reception): quick actions, today's room counts, urgent
 * requests. Management (Direction, admin): occupancy, resolution and urgent requests.
 * Every number links to the matching filtered list.
 */
export function DashboardClient({ role, rooms, tickets }: { role: Role; rooms: HotelRoom[]; tickets: Reclamation[] }) {
  const rights = useRights();
  const router = useRouter();
  const p = useHotelState({ rooms, reclamations: tickets });
  const mutations = useTicketMutations(p);
  const actions = useTicketActions({
    pending: p.isPending,
    onAcknowledge: can(rights, "requests.acknowledge") ? mutations.acknowledge : undefined,
    onResolve: can(rights, "requests.resolve") ? mutations.resolve : undefined,
  });

  const counts = useMemo(() => roomStatusCounts(p.liveRooms), [p.liveRooms]);
  const urgent = useMemo(() => p.tickets.filter(isUrgentOpenTicket), [p.tickets]);
  const now = useNow();
  const late = useMemo(() => p.tickets.filter((t) => minutesLate(t, now) != null).length, [p.tickets, now]);
  const go = (href: string) => () => router.push(href);
  const openRequest = (t: Reclamation) => router.push(`/requests/${t.id}`);

  const urgentPanel = (
    <UrgentTicketsPanel
      title="Urgences"
      description={`${plural(urgent.length, "ouverte")} en priorité urgente ou haute`}
      tickets={urgent.slice(0, 5)}
      actions={actions}
      onViewAll={go("/requests")}
      onOpenTicket={openRequest}
    />
  );

  if (role === "reception") return <FrontDesk p={p} counts={counts} late={p.tickets.filter((t) => minutesLate(t, now) != null).sort(byUrgency)} go={go} onOpen={openRequest} />;

  const mttr = averageResolutionMinutes(p.tickets);
  return (
    <>
      <KpiGrid>
        <Kpi label="Taux d’occupation" value={percent(counts.occupied, p.liveRooms.length)} hint={`${counts.occupied} sur ${plural(p.liveRooms.length, "chambre")}`} icon={<Hotel />} onClick={go("/rooms?status=OCCUPIED")} />
        <Kpi label="Prêtes à la vente" value={counts.vacantClean} hint="Libres et propres" tone="success" icon={<Sparkles />} onClick={go("/rooms?status=VACANT_CLEAN")} />
        <Kpi label="À traiter" value={p.attentionCount} hint="À nettoyer ou problème ouvert" tone={p.attentionCount ? "warning" : "neutral"} icon={<TriangleAlert />} onClick={go("/rooms?status=ATTENTION")} />
        <Kpi
          label="Problèmes ouverts"
          value={p.openCount}
          hint={late ? `${late} en retard` : p.openCount ? "Aucun en retard" : "Tout est résolu"}
          tone={late ? "danger" : p.openCount ? "warning" : "neutral"}
          icon={<ClipboardList />}
          onClick={go("/requests")}
        />
      </KpiGrid>

      <div className="grid grid-cols-1 gap-section lg:grid-cols-2">
        <RoomStatusPanel rooms={p.liveRooms} />
        <Panel title="Résolution" description="Part résolue et délai de résolution" icon={<Timer />}>
          <KpiGrid columns={2}>
            <Kpi label="Résolues" value={percent(p.tickets.length - p.openCount, p.tickets.length)} hint={`sur ${p.tickets.length}`} tone="success" />
            <Kpi label="Délai moyen de résolution" value={formatMinutes(mttr)} hint={ALL_KINDS} />
          </KpiGrid>
          <div className="mt-5">
            <TicketsByDepartmentChart tickets={p.tickets} />
          </div>
        </Panel>
      </div>

      {urgentPanel}
    </>
  );
}

const TILES: Record<RequestKind, { icon: ReactNode; tone: string }> = {
  complaint: { icon: <MessageSquareWarning aria-hidden />, tone: "bg-warning-subtle text-warning" },
  intervention: { icon: <Wrench aria-hidden />, tone: "bg-special-subtle text-special" },
  demand: { icon: <ConciergeBell aria-hidden />, tone: "bg-success-subtle text-success" },
};
const LATE_SHOWN = 5;

/** Reception's home: create in one tap, what is late, then the rooms. */
function FrontDesk({
  p,
  counts,
  late,
  go,
  onOpen,
}: {
  p: ReturnType<typeof useHotelState>;
  counts: ReturnType<typeof roomStatusCounts>;
  late: Reclamation[];
  go: (href: string) => () => void;
  onOpen: (ticket: Reclamation) => void;
}) {
  const quick = useQuickDispatch();
  const [all, setAll] = useState(false);
  return (
    <>
      {quick && (
        <section aria-labelledby="create-title" data-tour="fab">
          <h2 id="create-title" className="mb-2 text-base font-semibold tracking-tight">
            Créer
          </h2>
          <div className="grid gap-2 sm:grid-cols-3">
          {KIND_ORDER.map((kind) => (
            <button
              key={kind}
              type="button"
              onClick={() => quick.openDispatch(kind)}
              className="focus-ring flex min-h-20 items-center gap-3.5 rounded-xl border border-border bg-surface p-3.5 text-left shadow-card transition-colors hover:border-border-hover hover:bg-surface-hover"
            >
              <span className={cn("grid size-12 shrink-0 place-items-center rounded-xl [&>svg]:size-6", TILES[kind].tone)}>{TILES[kind].icon}</span>
              <span className="min-w-0 flex-1">
                <span className="block text-lg font-semibold tracking-tight">{REQUEST_KINDS[kind].label}</span>
                <span className="block text-sm text-fg-muted">{REQUEST_KINDS[kind].hint}</span>
              </span>
              <ChevronRight className="size-5 shrink-0 text-fg-muted" aria-hidden />
            </button>
          ))}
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

      <KpiGrid>
        <Kpi label="Libres et propres" value={counts.vacantClean} hint="Prêtes pour l’arrivée" tone="success" onClick={go("/rooms?status=VACANT_CLEAN")} />
        <Kpi label="À nettoyer" value={counts.dirty} hint="En attente de la gouvernance" tone={counts.dirty ? "danger" : "neutral"} onClick={go("/rooms?status=DIRTY")} />
        <Kpi className="max-sm:hidden" label="Occupées" value={counts.occupied} hint={`${percent(counts.occupied, p.liveRooms.length)} sur ${plural(p.liveRooms.length, "chambre")}`} onClick={go("/rooms?status=OCCUPIED")} />
        <Kpi className="max-sm:hidden" label="Problèmes ouverts" value={p.openCount} hint={ALL_KINDS} onClick={go("/requests")} />
      </KpiGrid>
    </>
  );
}
