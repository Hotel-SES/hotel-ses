"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowLeft, Check, Plus } from "lucide-react";
import type { HotelRoom, Reclamation } from "@/utils/roomsData";
import { DetailFrame, type DetailFrameKind } from "@/components/features/detail/DetailFrame";
import { DeadlineBadge } from "@/components/features/DeadlineBadge";
import { Card, Line, Lines, Section, ShowMore } from "@/components/features/PageParts";
import { ProblemBars } from "@/components/features/ProblemBars";
import { TicketStatusBadge } from "@/components/features/StatusBadges";
import { RoomLogForms } from "@/components/features/room/RoomLogForms";
import { useDelogement } from "@/components/features/room/Delogement";
import { RoomStay } from "@/components/features/room/RoomStay";
import { NotesPreview } from "@/components/features/RequestNotes";
import { PhotoThumbs } from "@/components/features/RequestPhotos";
import { ResolveForm } from "@/components/features/ResolveForm";
import { InterventionForm } from "@/components/features/work/ReportFault";
import { createRapidReclamation } from "@/app/actions";
import { sendPhotos } from "@/lib/send-photos";
import { FAULT_SERVICE } from "@/lib/workspaces";
import { useBlocks, useProblems, useServices } from "@/components/app/HotelLists";
import { useRights } from "@/components/app/RightsProvider";
import { Button } from "@/components/ui/button";
import { useHotelState } from "@/hooks/useHotelState";
import { useRoomControls } from "@/hooks/useRoomControls";
import { useTicketMutations } from "@/hooks/useTicketMutations";
import { formatDuration } from "@/lib/analytics";
import { formatIncidentDate, plural } from "@/lib/format";
import { can } from "@/lib/permissions";
import { OTHER_PROBLEM, OTHER_PROBLEM_LABEL, countProblems } from "@/lib/problems";
import type { RoomMove } from "@/lib/room-moves";
import { isTicketForRoom, roomLocation } from "@/lib/rooms";
import { isOpenTicket } from "@/lib/tickets";
import { computeRoomAnalytics } from "@/utils/roomAnalytics";

const HISTORY = 5;

export function RoomDetailView({ room: loaded, tickets, movedFrom, frame }: { room: HotelRoom; tickets: Reclamation[]; movedFrom: RoomMove | null; frame: DetailFrameKind }) {
  const rights = useRights();
  const router = useRouter();
  const blocks = useBlocks();
  const p = useHotelState({ rooms: useMemo(() => [loaded], [loaded]), reclamations: tickets, selectedRoomId: loaded.id });
  const room = p.selectedRoom ?? loaded;
  const mutations = useTicketMutations(p);
  const controls = useRoomControls(p, { stay: can(rights, "rooms.stay"), cleaning: can(rights, "rooms.cleaning"), service: can(rights, "rooms.service") });
  const openMove = useDelogement();
  const [takingOut, setTakingOut] = useState(false);
  const mayTakeOut = can(rights, "rooms.service") && can(rights, "requests.create");
  const [logging, setLogging] = useState(false);
  const [resolving, setResolving] = useState<Reclamation | null>(null);
  const close = () => (frame === "sheet" ? router.back() : router.push("/rooms"));

  const own = useMemo(() => p.tickets.filter((t) => isTicketForRoom(t, room)).sort((a, b) => (b.created_at ?? "").localeCompare(a.created_at ?? "")), [room, p.tickets]);
  const open = own.filter(isOpenTicket);
  const problems = useProblems();
  const mayOpen = can(rights, "requests.view");

  if (logging)
    return (
      <DetailFrame
        frame={frame}
        view="log"
        title="Signaler un problème"
        description={`Chambre ${room.room_number}`}
        onClose={close}
        footer={
          <Button variant="outline" size="touch" onClick={() => setLogging(false)} leftIcon={<ArrowLeft className="size-4" aria-hidden />}>
            Retour à la chambre
          </Button>
        }
      >
        <RoomLogForms mode={p.logMode} onModeChange={p.setLogMode} onCreate={mutations.createInSelectedRoom} onRecordPast={mutations.recordInSelectedRoom} pending={p.isPending} />
      </DetailFrame>
    );

  if (resolving)
    return (
      <DetailFrame
        frame={frame}
        view="resolve"
        title="Marquer comme résolue"
        description={`Chambre ${room.room_number} · ${problems.label(resolving)}`}
        onClose={close}
        footer={
          <Button variant="outline" size="touch" onClick={() => setResolving(null)} leftIcon={<ArrowLeft className="size-4" aria-hidden />}>
            Retour à la chambre
          </Button>
        }
      >
        <ResolveForm
          department={resolving.department}
          requestId={resolving.id}
          pending={p.isPending}
          onResolve={(note) => {
            mutations.resolve(resolving.id, note);
            setResolving(null);
          }}
        />
      </DetailFrame>
    );

  if (takingOut)
    return (
      <DetailFrame
        frame={frame}
        view="out"
        title="Mettre hors service"
        description={`Chambre ${room.room_number} · la maintenance et la réception sont prévenues`}
        onClose={close}
        footer={
          <Button variant="outline" size="touch" onClick={() => setTakingOut(false)} leftIcon={<ArrowLeft className="size-4" aria-hidden />}>
            Retour à la chambre
          </Button>
        }
      >
        <InterventionForm
          outOfService="always"
          send={async (input, photos) => {
            const res = await createRapidReclamation({ roomId: room.id, department: FAULT_SERVICE, ...input });
            if (res.success) {
              const unsent = await sendPhotos(res.data.id, "problem", photos);
              setTakingOut(false);
              p.flash(unsent ? "danger" : "success", `Chambre ${room.room_number} hors service.${unsent ? ` ${unsent}` : ""}`);
            }
            return res;
          }}
        />
      </DetailFrame>
    );

  return (
    <DetailFrame
      frame={frame}
      view="room"
      wide
      title={`Chambre ${room.room_number}`}
      description={roomLocation(room, blocks.label)}
      onClose={close}
      footer={
        can(rights, "requests.create") && (
          <Button variant="primary" size="touch" onClick={() => setLogging(true)} leftIcon={<Plus className="size-4" aria-hidden />}>
            Signaler un problème
          </Button>
        )
      }
    >
      <div className="flex flex-col gap-5">
        <Section title="Problèmes ouverts" count={open.length}>
          {open.length === 0 ? (
            <p className="text-sm text-fg-muted">Aucun problème ouvert.</p>
          ) : (
            <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              {open.map((t) => (
                <OpenProblem
                  key={t.id}
                  ticket={t}
                  pending={p.isPending}
                  onOpen={mayOpen ? () => router.push(`/requests/${t.id}`) : undefined}
                  onTake={can(rights, "requests.acknowledge") ? mutations.acknowledge : undefined}
                  onResolve={can(rights, "requests.resolve") ? setResolving : undefined}
                />
              ))}
            </ul>
          )}
        </Section>
        <div className="grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2">
          <RoomStay room={room} controls={controls} movedFrom={movedFrom} onMove={openMove ? () => openMove(room.room_number) : undefined} onTakeOut={mayTakeOut ? () => setTakingOut(true) : undefined} />
          <RoomHistory room={room} tickets={own} linked={mayOpen} />
        </div>
      </div>
    </DetailFrame>
  );
}

function OpenProblem({ ticket, pending, onOpen, onTake, onResolve }: { ticket: Reclamation; pending: boolean; onOpen?: () => void; onTake?: (id: number) => void; onResolve?: (ticket: Reclamation) => void }) {
  const problem = useProblems().label(ticket);
  const serviceName = useServices().name;
  const take = ticket.status === "OPEN" ? onTake : undefined;
  return (
    <Card
      label={onOpen && `${problem} : détails`}
      onClick={onOpen}
      footer={
        take ? (
          <Button variant="secondary" size="lg" className="w-full justify-center" disabled={pending} onClick={() => take(ticket.id)}>
            Prendre en charge
          </Button>
        ) : (
          onResolve && (
            <Button variant="success" size="lg" className="w-full justify-center" disabled={pending} onClick={() => onResolve(ticket)} leftIcon={<Check className="size-4" aria-hidden />}>
              Marquer comme résolue
            </Button>
          )
        )
      }
    >
      <span className="flex items-start justify-between gap-2">
        <span className="min-w-0 font-medium">{problem}</span>
        <DeadlineBadge ticket={ticket} />
      </span>
      {ticket.description && <span className="mt-0.5 line-clamp-2 text-sm text-fg-muted">{ticket.description}</span>}
      <span className="mt-0.5 block text-sm text-fg-muted">
        {serviceName(ticket.department)} · {ticket.assigned_to?.full_name ?? "Non affectée"}
      </span>
      <NotesPreview notes={ticket.notes} className="mt-2" />
      <PhotoThumbs photos={ticket.photos} className="mt-2" />
    </Card>
  );
}

function RoomHistory({ room, tickets, linked }: { room: HotelRoom; tickets: Reclamation[]; linked: boolean }) {
  const catalog = useProblems();
  const serviceName = useServices().name;
  const [shown, setShown] = useState(HISTORY);
  const [trends, setTrends] = useState(false);
  const resolved = tickets.filter((t) => !isOpenTicket(t));
  const analytics = useMemo(() => computeRoomAnalytics(room, tickets), [room, tickets]);
  const average = analytics.avgResolutionMinutes === null ? "" : ` · délai moyen ${formatDuration(analytics.avgResolutionMinutes)}`;
  return (
    <Section title="Historique" count={resolved.length}>
      {tickets.length === 0 ? (
        <p className="text-sm text-fg-muted">Rien n’a encore été signalé.</p>
      ) : (
        <Lines>
          {resolved.slice(0, shown).map((t) => (
            <Line
              key={t.id}
              href={linked ? `/requests/${t.id}` : undefined}
              title={catalog.label(t)}
              detail={
                <>
                  {t.resolution_note && <span className="line-clamp-2 text-fg-secondary">{t.resolution_note}</span>}
                  <span className="block">
                    {formatIncidentDate(t.created_at).formatted} · {serviceName(t.department)}
                  </span>
                </>
              }
              trailing={<><PhotoThumbs photos={t.photos} max={2} /><TicketStatusBadge status={t.status} /></>}
            />
          ))}
          {resolved.length > shown && (
            <li className="pb-3">
              <ShowMore left={resolved.length - shown} onClick={() => setShown((n) => n + 20)} />
            </li>
          )}
          <Line title="Tendances" detail={`${plural(tickets.length, "signalée")}${average}`} onClick={() => setTrends((open) => !open)} expanded={trends} />
          {trends && (
            <li className="px-1 py-3">
              <RoomTrends analytics={analytics} tickets={tickets} />
            </li>
          )}
        </Lines>
      )}
    </Section>
  );
}

function RoomTrends({ analytics, tickets }: { analytics: ReturnType<typeof computeRoomAnalytics>; tickets: Reclamation[] }) {
  const unlisted = countProblems(tickets).filter((p) => p.category === OTHER_PROBLEM);
  const { rushHour, topProblems } = analytics;
  return (
    <div className="flex flex-col gap-4 text-sm">
      <div>
        <h3 className="font-medium">Heure de pointe</h3>
        <p className="text-fg-muted">
          {rushHour ? `${rushHour.hourRange} · ${plural(rushHour.totalForHourOfDay, "problème")} à cette heure, dont ${rushHour.count} le ${rushHour.date}` : "Historique encore insuffisant."}
        </p>
      </div>
      {topProblems.length > 0 && (
        <div>
          <h3 className="mb-1 font-medium">Les plus signalés</h3>
          <ProblemBars problems={topProblems} />
        </div>
      )}
      {unlisted.length > 0 && (
        <div>
          <h3 className="font-medium">Hors liste (« {OTHER_PROBLEM_LABEL} »)</h3>
          <ul>
            {unlisted.map((p) => (
              <li key={p.key} className="flex min-h-9 items-center gap-3">
                <span className="min-w-0 flex-1">{p.other_problem}</span>
                <span className="shrink-0 text-fg-muted">{p.lastAt ? `le ${formatIncidentDate(p.lastAt).formatted}` : ""}</span>
                <span className="shrink-0 tabular-nums text-fg-secondary">{p.count}×</span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
