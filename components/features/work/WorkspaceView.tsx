"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Check, Hand, UserRoundPlus, Wrench } from "lucide-react";
import { ResolveForm } from "@/components/features/ResolveForm";
import { SentInterventions } from "@/components/features/work/SentInterventions";
import { OutOfServiceRooms } from "@/components/features/work/OutOfServiceRooms";
import { VacatedRooms } from "@/components/features/work/VacatedRooms";
import { ReportFaultSheet } from "@/components/features/work/ReportFault";
import { useQuickDispatch } from "@/components/app/QuickDispatch";
import { useRights } from "@/components/app/RightsProvider";
import { can } from "@/lib/permissions";
import type { HotelRoom, Reclamation } from "@/utils/roomsData";
import type { TeamMember } from "@/lib/server/workspace";
import { ResponsiveSheet } from "@/components/app/ResponsiveSheet";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { EmptyState, PageStack } from "@/components/features/Panel";
import { ChefBadge, PriorityBadge, TicketStatusBadge, ToneBadge } from "@/components/features/StatusBadges";
import { CardGrid, Section, SummaryLine } from "@/components/features/PageParts";
import { RequestCard } from "@/components/features/RequestCard";
import { DeadlineBadge } from "@/components/features/DeadlineBadge";
import { useNow } from "@/hooks/useNow";
import { useActions, useSyncedState } from "@/hooks/useActions";
import { avatarSrc } from "@/lib/avatar";
import { formatIncidentDate, plural } from "@/lib/format";
import { useBlocks, useJobs, useProblems } from "@/components/app/HotelLists";
import { CLEANING_LABEL, CLEANING_TONE, NEXT_CLEANING, isOutOfService, roomLocation, skippedRoomsNote } from "@/lib/rooms";
import { openMovesByRoom, type RoomMove } from "@/lib/room-moves";
import { photoKindFor, photoKindsFor } from "@/lib/photos";
import { kindWords } from "@/lib/request-kinds";
import { byUrgency, minutesLate, roomNameOf } from "@/lib/tickets";
import { cn } from "@/lib/utils";
import { cycleRoomCleaning, returnRoomToService } from "@/app/actions";
import { reassignRequest, resolveRequest, takeRequest } from "@/app/work-actions";
import { setRoomsCleaning, undoRequestStatus, undoRoomsCleaning } from "@/app/bulk-actions";
import { TabBar } from "@/components/ui/tab-bar";
import { SelectionBar } from "@/components/ui/selection-bar";
import { RequestNotes } from "@/components/features/RequestNotes";
import { AddPhotos, RequestPhotos } from "@/components/features/RequestPhotos";

type SectionId = "requests" | "sent" | "rooms";
type Step = "take" | "resolve";
type Choice = "assign" | "resolve";
const NO_ROOMS: readonly number[] = [];
const NO_MOVES: readonly RoomMove[] = [];

export function WorkspaceView({
  title,
  department,
  tickets: serverTickets,
  sent = [],
  rooms: serverRooms,
  underRepair = NO_ROOMS,
  moves = NO_MOVES,
  startOnRooms = false,
  team,
  me,
  withRooms,
}: {
  title: string;
  department: string;
  tickets: Reclamation[];
  sent?: Reclamation[];
  rooms: HotelRoom[];
  underRepair?: readonly number[];
  moves?: readonly RoomMove[];
  startOnRooms?: boolean;
  team: TeamMember[];
  me: { staffId: number | null; lead: boolean };
  withRooms: boolean;
}) {
  const router = useRouter();
  const { run, runForResult, refused, flash, isPending } = useActions();
  const rights = useRights();
  const canReport = can(rights, "requests.report");
  const hasFab = useQuickDispatch() !== null;
  const [reporting, setReporting] = useState<string | null>(null);
  const catalog = useProblems();
  const jobs = useJobs();
  const blocks = useBlocks();
  const [tickets, setTickets] = useSyncedState(serverTickets);
  const [allRooms, setRooms] = useSyncedState(serverRooms);
  const rooms = useMemo(() => allRooms.filter((r) => !isOutOfService(r)), [allRooms]);
  const outOfService = useMemo(() => allRooms.filter(isOutOfService), [allRooms]);
  const movedOut = useMemo(() => openMovesByRoom(moves), [moves]);
  const vacated = rooms.some((r) => movedOut.has(r.id));
  const listed = vacated ? rooms.filter((r) => !movedOut.has(r.id)) : rooms;
  const repairing = useMemo(() => new Set(underRepair), [underRepair]);
  const [picked, setPicked] = useState<Set<number>>(() => new Set());
  const togglePick = (id: number) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const words = kindWords(department);
  const [section, setSection] = useState<SectionId>(startOnRooms ? "rooms" : "requests");
  const [notingId, setNotingId] = useState<number | null>(null);
  const [detailId, setDetailId] = useState<number | null>(null);
  const [choosing, setChoosing] = useState<{ ticket: Reclamation; choice: Choice } | null>(null);

  const open = useMemo(() => tickets.filter((t) => t.status !== "RESOLVED").sort(byUrgency), [tickets]);
  const mine = useMemo(() => open.filter((t) => me.staffId !== null && t.assigned_staff_id === me.staffId), [open, me.staffId]);
  const unassigned = useMemo(() => open.filter((t) => !t.assigned_staff_id), [open]);
  const others = useMemo(() => open.filter((t) => t.assigned_staff_id && t.assigned_staff_id !== me.staffId), [open, me.staffId]);
  const now = useNow();
  const late = open.filter((t) => minutesLate(t, now) != null).length;
  const [resolving, setResolving] = useState<{ ticket: Reclamation; forMember?: TeamMember } | null>(null);
  const chef = team.find((m) => m.is_supervisor);
  const teamById = useMemo(() => new Map(team.map((m) => [m.id, m])), [team]);

  const act = (ticket: Reclamation, forMember?: TeamMember, note?: string) =>
    runForResult(async () => {
      const step: Step = note === undefined ? "take" : "resolve";
      const res = note === undefined ? await takeRequest(ticket.id, forMember?.id) : await resolveRequest(ticket.id, note, forMember?.id);
      if (!res.success) {
        refused(res, res.error || "Action impossible.");
        return false;
      }
      const assigned = res.data.assignedTo;
      setTickets((prev) =>
        prev.map((t) =>
          t.id === ticket.id
            ? {
                ...t,
                status: step === "take" ? "IN_PROGRESS" : "RESOLVED",
                assigned_staff_id: step === "take" || !t.assigned_staff_id || forMember ? assigned.id : t.assigned_staff_id,
                assigned_to: step === "take" || !t.assigned_staff_id || forMember ? { full_name: assigned.name, role: "" } : t.assigned_to,
              }
            : t
        )
      );
      const who = forMember ? ` pour ${forMember.full_name}` : "";
      const before = res.data.before;
      flash("success", step === "take" ? `${roomNameOf(ticket)} : ${forMember ? `affectée à ${forMember.full_name}` : "prise en charge"}.` : `${roomNameOf(ticket)} : résolue${who}.`, {
        label: "Annuler",
        onClick: () =>
          run(async () => {
            const undone = await undoRequestStatus([before], step === "take" ? assigned.id : undefined);
            if (!undone.success) return refused(undone, undone.error || "Impossible d’annuler.");
            setTickets((prev) => prev.map((t) => (t.id === ticket.id ? ticket : t)));
            flash("success", `Annulé : ${words.the} est revenue à son état d’avant.`);
          }),
      });
      return true;
    });

  const reassign = (ticket: Reclamation, member: TeamMember) =>
    run(async () => {
      const from = ticket.assigned_staff_id ?? null;
      const res = await reassignRequest(ticket.id, member.id, from);
      if (!res.success) return refused(res, res.error || "Impossible d’affecter.");
      setTickets((prev) => prev.map((t) => (t.id === ticket.id ? { ...t, assigned_staff_id: member.id, assigned_to: { full_name: member.full_name, role: member.role } } : t)));
      const previous = teamById.get(from ?? 0);
      flash("success", `${roomNameOf(ticket)} : affectée à ${member.id === me.staffId ? "vous" : member.full_name}.`, previous && {
        label: "Annuler",
        onClick: () =>
          run(async () => {
            const undone = await reassignRequest(ticket.id, previous.id, member.id);
            if (!undone.success) return refused(undone, undone.error || "Impossible d’annuler.");
            setTickets((prev) => prev.map((t) => (t.id === ticket.id ? ticket : t)));
            flash("success", `Annulé : ${words.the} revient à ${previous.id === me.staffId ? "vous" : previous.full_name}.`);
          }),
      });
    });

  const choose = (ticket: Reclamation, choice: Choice) => {
    setDetailId(null);
    setChoosing({ ticket, choice });
  };

  const advanceRoom = (room: HotelRoom) =>
    run(async () => {
      const next = NEXT_CLEANING[room.cleaning_status] ?? "DIRTY";
      const res = await cycleRoomCleaning(room.id, next, room.cleaning_status);
      if (!res.success) return refused(res, res.error || "Impossible de mettre à jour l’état de ménage.");
      setRooms((prev) => (next === "CLEAN" ? prev.filter((r) => r.id !== room.id) : prev.map((r) => (r.id === room.id ? { ...r, cleaning_status: next } : r))));
      flash("success", `Chambre ${room.room_number} : ${CLEANING_LABEL[next].toLowerCase()}.`, {
        label: "Annuler",
        onClick: () =>
          run(async () => {
            const undone = await cycleRoomCleaning(room.id, room.cleaning_status, next);
            if (!undone.success) return refused(undone, undone.error || "Impossible d’annuler.");
            putBack([room]);
            flash("success", `Annulé : chambre ${room.room_number}, ${CLEANING_LABEL[room.cleaning_status].toLowerCase()}.`);
          }),
      });
    });

  const returnToService = (room: HotelRoom) =>
    run(async () => {
      const res = await returnRoomToService(room.id, room.out_of_service_at ?? "");
      if (!res.success) return refused(res, res.error || "Impossible de remettre la chambre en service.");
      setRooms((prev) => prev.filter((r) => r.id !== room.id || r.cleaning_status !== "CLEAN").map((r) => (r.id === room.id ? { ...r, out_of_service_at: null, out_of_service_reason: null } : r)));
      flash("success", `Chambre ${room.room_number} de nouveau en service. La réception est prévenue.`);
    });

  const putBack = (back: HotelRoom[]) =>
    setRooms((prev) => {
      const ids = new Set(back.map((r) => r.id));
      return [...prev.filter((r) => !ids.has(r.id)), ...back].sort((a, b) => a.room_number.localeCompare(b.room_number, "fr", { numeric: true }));
    });

  const setPickedRooms = (status: HotelRoom["cleaning_status"]) =>
    run(async () => {
      const chosen = rooms.filter((r) => picked.has(r.id));
      if (!chosen.length) return;
      const res = await setRoomsCleaning(chosen.map((r) => ({ id: r.id, cleaning_status: r.cleaning_status })), status);
      if (!res.success) return refused(res, res.error || "Impossible de mettre à jour ces chambres.");
      const ids = new Set(res.data.before.map((r) => r.id));
      if (res.data.skipped) router.refresh();
      setRooms((prev) => (status === "CLEAN" ? prev.filter((r) => !ids.has(r.id)) : prev.map((r) => (ids.has(r.id) ? { ...r, cleaning_status: status } : r))));
      setPicked(new Set());
      const before = res.data.before;
      const count = chosen.length - res.data.skipped;
      flash("success", `${plural(count, "chambre")} : ${CLEANING_LABEL[status].toLowerCase()}. ${skippedRoomsNote(res.data.skipped)}`.trim(), before.length ? {
        label: "Annuler",
        onClick: () =>
          run(async () => {
            const undone = await undoRoomsCleaning(before, status);
            if (!undone.success) return refused(undone, undone.error || "Impossible d’annuler.");
            if (undone.data.skipped) router.refresh();
            const back = chosen.filter((r) => ids.has(r.id));
            putBack(back);
            const n = back.length - undone.data.skipped;
            flash("success", `Annulé : ${plural(n, "chambre")} ${n > 1 ? "sont revenues" : "est revenue"} à leur état d’avant. ${skippedRoomsNote(undone.data.skipped)}`.trim());
          }),
      } : undefined);
    });

  const nameOf = (ticket: Reclamation) => teamById.get(ticket.assigned_staff_id ?? 0)?.full_name ?? ticket.assigned_to?.full_name;
  const stepOf = (ticket: Reclamation): Step => (ticket.status === "OPEN" ? "take" : "resolve");

  const candidates = choosing?.choice === "assign" ? team.filter((m) => m.id !== choosing.ticket.assigned_staff_id) : team;

  const mainButton = (ticket: Reclamation, after?: () => void) => {
    const step = stepOf(ticket);
    return (
      <Button
        variant={step === "take" ? "primary" : "success"}
        size="lg"
        className="w-full justify-center"
        disabled={isPending}
        onClick={() => {
          if (step === "take") act(ticket);
          else setResolving({ ticket });
          after?.();
        }}
        leftIcon={step === "take" ? <Hand className="size-4" aria-hidden /> : <Check className="size-4" aria-hidden />}
      >
        {step === "take" ? "Prendre en charge" : "Marquer comme résolue"}
      </Button>
    );
  };

  const group = (label: string, items: Reclamation[], empty?: string) =>
    (items.length > 0 || empty) && (
      <Section title={label} count={items.length || undefined}>
        {items.length ? (
          <CardGrid>
            {items.map((ticket) => (
              <RequestCard
                key={ticket.id}
                ticket={ticket}
                onOpen={(t) => setDetailId(t.id)}
                person={ticket.assigned_staff_id && ticket.assigned_staff_id !== me.staffId ? nameOf(ticket) : undefined}
                footer={
                  me.staffId !== null && (
                    <div className="flex flex-col gap-2">
                      <AddPhotos requestId={ticket.id} kind={photoKindFor(ticket.status)} already={ticket.photos?.length ?? 0} about={roomNameOf(ticket)} onNote={me.lead ? () => setNotingId(ticket.id) : undefined} />
                      {mainButton(ticket)}
                    </div>
                  )
                }
              />
            ))}
          </CardGrid>
        ) : (
          <p className="text-sm text-fg-muted">{empty}</p>
        )}
      </Section>
    );

  const sections: { id: SectionId; label: string; badge?: number }[] = [
    { id: "requests", label: words.plural, badge: open.length },
    ...(canReport ? [{ id: "sent" as const, label: "Interventions", badge: sent.filter((t) => t.status !== "RESOLVED").length }] : []),
    { id: "rooms", label: "Chambres", badge: allRooms.length },
  ];
  const detail = tickets.find((t) => t.id === detailId);
  const noting = tickets.find((t) => t.id === notingId);

  return (
    <PageStack>
      <SummaryLine
        action={
          canReport && (
            <Button variant="outline" size="touch" className={cn(!hasFab && "max-md:hidden")} onClick={() => setReporting("")} leftIcon={<Wrench className="size-4" aria-hidden />}>
              Nouvelle intervention
            </Button>
          )
        }
      >
        {plural(open.length, "ouverte")}
        {late > 0 && <span className="text-danger"> · {late} en retard</span>}
        {chef && ` · Chef : ${chef.id === me.staffId ? "vous" : chef.full_name}`}
      </SummaryLine>
      {withRooms && <TabBar label={title} tabs={sections} value={section} onChange={setSection} />}
      <div>
        {section === "requests" && (
          <div className="flex flex-col gap-6">
            {open.length === 0 && <EmptyState title={`Aucune ${words.one} ouverte`} description="Le service est à jour." />}
            {open.length > 0 && me.staffId !== null && group(`Mes ${words.many}`, mine, "Rien pour vous en ce moment.")}
            {open.length > 0 && group("À prendre", unassigned, "Rien à prendre.")}
            {me.lead && group("Reste de l’équipe", others)}
          </div>
        )}
        {section === "sent" && <SentInterventions tickets={sent} />}
        {section === "rooms" && vacated && (
          <div className="mb-6">
            <VacatedRooms rooms={rooms} moves={movedOut} pending={isPending} onClean={advanceRoom} onReport={canReport ? (room) => setReporting(room.room_number) : undefined} />
          </div>
        )}
        {section === "rooms" && can(rights, "rooms.service") && outOfService.length > 0 && (
          <div className="mb-6">
            <OutOfServiceRooms rooms={outOfService} underRepair={repairing} pending={isPending} onReturn={returnToService} />
          </div>
        )}
        {section === "rooms" && vacated && listed.length > 0 && (
          <h2 className="mb-2 text-base font-semibold tracking-tight">
            Autres chambres <span className="font-normal text-fg-muted tabular-nums">({listed.length})</span>
          </h2>
        )}
        {section === "rooms" &&
          (listed.length ? (
            <ul className="flex flex-col gap-3">
              {listed.map((room) => {
                const next = NEXT_CLEANING[room.cleaning_status] ?? "DIRTY";
                return (
                  <li key={room.id} className={cn("flex flex-wrap items-center gap-3 rounded-xl border bg-surface p-3 shadow-card transition-colors sm:p-4", picked.has(room.id) ? "border-brand" : "border-border")}>
                    <label className="-m-2 grid size-11 shrink-0 cursor-pointer place-items-center rounded-lg hover:bg-surface-hover">
                      <input type="checkbox" checked={picked.has(room.id)} onChange={() => togglePick(room.id)} aria-label={`Sélectionner la chambre ${room.room_number}`} className="size-5 accent-[var(--color-brand)]" />
                    </label>
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-semibold tracking-tight">Chambre {room.room_number}</span>
                        <ToneBadge tone={CLEANING_TONE[room.cleaning_status]}>{CLEANING_LABEL[room.cleaning_status]}</ToneBadge>
                      </p>
                      <p className="mt-0.5 text-sm text-fg-muted">
                        {roomLocation(room, blocks.label)} · {room.is_occupied ? "Occupée" : "Libre"}
                      </p>
                    </div>
                    <div className="flex w-full gap-2 sm:w-auto">
                      <Button variant={next === "CLEAN" ? "primary" : "secondary"} size="touch" className="flex-1 justify-center sm:flex-none" disabled={isPending} onClick={() => advanceRoom(room)}>
                        Passer à : {CLEANING_LABEL[next]}
                      </Button>
                      {canReport && (
                        <Button variant="outline" size="touch" className="justify-center" aria-label={`Nouvelle intervention, chambre ${room.room_number}`} onClick={() => setReporting(room.room_number)}>
                          Intervention
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : vacated ? null : (
            <EmptyState title="Toutes les chambres sont propres" description="Une chambre apparaît ici dès qu’elle est à nettoyer." />
          ))}
        {section === "rooms" && (
          <SelectionBar count={rooms.filter((r) => picked.has(r.id)).length} noun={["chambre", "chambres"]} onClear={() => setPicked(new Set())}>
            <Button size="sm" variant="secondary" disabled={isPending} onClick={() => setPickedRooms("CLEANING")}>
              {CLEANING_LABEL.CLEANING}
            </Button>
            <Button size="sm" variant="secondary" disabled={isPending} onClick={() => setPickedRooms("INSPECTING")}>
              {CLEANING_LABEL.INSPECTING}
            </Button>
            <Button size="sm" variant="primary" disabled={isPending} onClick={() => setPickedRooms("CLEAN")}>
              {CLEANING_LABEL.CLEAN}
            </Button>
          </SelectionBar>
        )}
      </div>

      {canReport && !hasFab && !(section === "rooms" && picked.size > 0) && (
        <div data-fab className="fixed inset-x-0 bottom-[calc(4rem+var(--safe-bottom))] z-30 border-t border-border bg-bg/90 px-page py-2.5 backdrop-blur-md md:hidden print:hidden">
          <Button variant="outline" size="lg" className="w-full justify-center bg-surface" onClick={() => setReporting("")} leftIcon={<Wrench className="size-4" aria-hidden />}>
            Nouvelle intervention
          </Button>
        </div>
      )}

      <ResponsiveSheet open={detail !== undefined} onOpenChange={(isOpen) => !isOpen && setDetailId(null)} title={detail ? roomNameOf(detail) : ""} description={detail && catalog.label(detail)}>
        {detail && (
          <div className="flex flex-col gap-4">
            <p className="flex flex-wrap items-center gap-2">
              <PriorityBadge priority={detail.priority} />
              <TicketStatusBadge status={detail.status} />
              <DeadlineBadge ticket={detail} />
            </p>
            {detail.description && <p className="whitespace-pre-line text-sm">{detail.description}</p>}
            <p className="text-sm text-fg-muted">
              Signalée {formatIncidentDate(detail.created_at).relative.toLowerCase()}, {formatIncidentDate(detail.created_at).time}
              {nameOf(detail) && ` · ${nameOf(detail)}`}
            </p>
            <RequestNotes key={detail.id} requestId={detail.id} notes={detail.notes} mayWrite={me.lead} />
            <RequestPhotos requestId={detail.id} known={detail.photos} kinds={photoKindsFor(detail.status)} />
            {detail.status !== "RESOLVED" && (
              <div className="flex flex-col gap-2">
                {me.staffId !== null && mainButton(detail, () => setDetailId(null))}
                {me.lead && (
                  <Button variant="outline" size="lg" className="w-full justify-center" disabled={isPending} onClick={() => choose(detail, "assign")} leftIcon={<UserRoundPlus className="size-4" aria-hidden />}>
                    {detail.assigned_staff_id ? "Affecter à quelqu’un d’autre" : "Affecter à…"}
                  </Button>
                )}
                {me.lead && stepOf(detail) === "resolve" && (
                  <Button variant="outline" size="lg" className="w-full justify-center" disabled={isPending} onClick={() => choose(detail, "resolve")}>
                    Résolue par…
                  </Button>
                )}
              </div>
            )}
          </div>
        )}
      </ResponsiveSheet>

      <ResponsiveSheet open={noting !== undefined} onOpenChange={(isOpen) => !isOpen && setNotingId(null)} title="Notes" description={noting && `${roomNameOf(noting)} · ${catalog.label(noting)}. Toute l’équipe les lit sur la carte.`}>
        {noting && <RequestNotes key={noting.id} requestId={noting.id} notes={noting.notes} mayWrite={me.lead} writing={!noting.notes?.length} />}
      </ResponsiveSheet>

      {canReport && <ReportFaultSheet open={reporting !== null} onOpenChange={(isOpen) => !isOpen && setReporting(null)} room={reporting || undefined} />}

      <ResponsiveSheet
        open={resolving !== null}
        onOpenChange={(isOpen) => !isOpen && setResolving(null)}
        title="Marquer comme résolue"
        description={resolving ? [roomNameOf(resolving.ticket), catalog.label(resolving.ticket), resolving.forMember && `par ${resolving.forMember.full_name}`].filter(Boolean).join(" · ") : undefined}
      >
        {resolving && (
          <ResolveForm
            department={department}
            requestId={resolving.ticket.id}
            pending={isPending}
            onResolve={async (note) => {
              if (await act(resolving.ticket, resolving.forMember, note)) setResolving(null);
            }}
          />
        )}
      </ResponsiveSheet>

      <ResponsiveSheet
        open={choosing !== null}
        onOpenChange={(isOpen) => !isOpen && setChoosing(null)}
        title={choosing?.choice === "resolve" ? "Résolue par qui ?" : `Affecter ${words.the} à…`}
        description={
          choosing
            ? `${roomNameOf(choosing.ticket)} · ${catalog.label(choosing.ticket)}. Votre nom reste enregistré comme la personne qui a fait l’action.`
            : undefined
        }
      >
        <ul className="flex flex-col gap-1">
          {candidates.map((member) => (
            <li key={member.id}>
              <button
                type="button"
                disabled={isPending}
                onClick={() => {
                  if (!choosing) return;
                  const forMember = member.id === me.staffId ? undefined : member;
                  if (choosing.choice === "assign") {
                    if (stepOf(choosing.ticket) === "take") act(choosing.ticket, forMember);
                    else reassign(choosing.ticket, member);
                  } else setResolving({ ticket: choosing.ticket, forMember });
                  setChoosing(null);
                }}
                className="focus-ring flex min-h-14 w-full items-center gap-3 rounded-lg px-3 text-left transition-colors hover:bg-surface-hover disabled:opacity-60"
              >
                <Avatar src={avatarSrc({ username: member.username, staffId: member.id })} name={member.full_name} size="md" />
                <span className="min-w-0 flex-1">
                  <span className="flex min-w-0 items-center gap-2 text-sm font-medium text-fg">
                    <span className="truncate">
                      {member.full_name}
                      {member.id === me.staffId && " (vous)"}
                    </span>
                    {member.is_supervisor && <ChefBadge />}
                  </span>
                  <span className="block truncate text-xs text-fg-muted">
                    {jobs.label(member.role)} · {member.is_present ? "présent" : "absent"}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      </ResponsiveSheet>
    </PageStack>
  );
}
