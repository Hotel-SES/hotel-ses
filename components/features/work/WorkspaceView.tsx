"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Check, Hand, Wrench } from "lucide-react";
import { ResolveForm } from "@/components/features/ResolveForm";
import { WorkHistory } from "@/components/features/work/WorkHistory";
import { SentInterventions } from "@/components/features/work/SentInterventions";
import { OutOfServiceRooms } from "@/components/features/work/OutOfServiceRooms";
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
import { kindWords } from "@/lib/request-kinds";
import { byUrgency, minutesLate, roomNameOf } from "@/lib/tickets";
import { cn } from "@/lib/utils";
import { cycleRoomCleaning, reopenRequest, returnRoomToService } from "@/app/actions";
import { resolveRequest, takeRequest } from "@/app/work-actions";
import { setRoomsCleaning, undoRequestStatus, undoRoomsCleaning } from "@/app/bulk-actions";
import { TabBar } from "@/components/ui/tab-bar";
import { SelectionBar } from "@/components/ui/selection-bar";
import { RequestPhotos } from "@/components/features/RequestPhotos";

type SectionId = "requests" | "sent" | "rooms" | "history";
type Step = "take" | "resolve";
const NO_ROOMS: readonly number[] = [];

/**
 * A team's workspace, made for a phone: one list, « Mes demandes » (assigned to me) then
 * « À prendre » (nobody has them yet), one button per card; a tap on the card opens the
 * rest. A team lead also sees what the others have. Housekeeping also gets the
 * interventions it sent to maintenance and the rooms to clean. « Historique » holds what
 * was resolved. Each change shows at once and is confirmed by the server.
 */
export function WorkspaceView({
  title,
  department,
  tickets: serverTickets,
  sent = [],
  rooms: serverRooms,
  underRepair = NO_ROOMS,
  team,
  me,
  withRooms,
}: {
  title: string;
  /** The service it works on: its requests are interventions, demandes or réclamations. */
  department: string;
  tickets: Reclamation[];
  /** The interventions this person sent to maintenance. */
  sent?: Reclamation[];
  /** Not clean, or out of service. */
  rooms: HotelRoom[];
  /** The rooms with an intervention still open. */
  underRepair?: readonly number[];
  team: TeamMember[];
  me: { staffId: number | null; lead: boolean };
  withRooms: boolean;
}) {
  const router = useRouter();
  const { run, runForResult, refused, flash, isPending } = useActions();
  const rights = useRights();
  const canReport = can(rights, "requests.report");
  /** The + button is there already (the administrator): no second one in the same place. */
  const hasFab = useQuickDispatch() !== null;
  /** « Nouvelle intervention » is open: for this room number, or "" to type it. */
  const [reporting, setReporting] = useState<string | null>(null);
  const catalog = useProblems();
  const jobs = useJobs();
  const blocks = useBlocks();
  const [tickets, setTickets] = useSyncedState(serverTickets);
  const [allRooms, setRooms] = useSyncedState(serverRooms);
  const rooms = useMemo(() => allRooms.filter((r) => !isOutOfService(r)), [allRooms]);
  const outOfService = useMemo(() => allRooms.filter(isOutOfService), [allRooms]);
  const repairing = useMemo(() => new Set(underRepair), [underRepair]);
  /** Rooms ticked for one change at once. */
  const [picked, setPicked] = useState<Set<number>>(() => new Set());
  const togglePick = (id: number) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  const words = kindWords(department);
  const [section, setSection] = useState<SectionId>("requests");
  /** The request whose details are open. */
  const [detailId, setDetailId] = useState<number | null>(null);
  /** The request a team lead is choosing a person for. */
  const [choosing, setChoosing] = useState<{ ticket: Reclamation; step: Step } | null>(null);

  const open = useMemo(() => tickets.filter((t) => t.status !== "RESOLVED").sort(byUrgency), [tickets]);
  const mine = useMemo(() => open.filter((t) => me.staffId !== null && t.assigned_staff_id === me.staffId), [open, me.staffId]);
  const unassigned = useMemo(() => open.filter((t) => !t.assigned_staff_id), [open]);
  const others = useMemo(() => open.filter((t) => t.assigned_staff_id && t.assigned_staff_id !== me.staffId), [open, me.staffId]);
  const now = useNow();
  const late = open.filter((t) => minutesLate(t, now) != null).length;
  /** The request being marked resolved, and the colleague it is done for. */
  const [resolving, setResolving] = useState<{ ticket: Reclamation; forMember?: TeamMember } | null>(null);
  const chef = team.find((m) => m.is_supervisor);
  const teamById = useMemo(() => new Map(team.map((m) => [m.id, m])), [team]);

  /** Takes a request, or resolves it when there is a `note`; true once done. */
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
      flash("success", step === "take" ? `${roomNameOf(ticket)} : prise en charge${who}.` : `${roomNameOf(ticket)} : résolue${who}.`, {
        label: "Annuler",
        onClick: () =>
          run(async () => {
            const undone = await undoRequestStatus([before]);
            if (!undone.success) return refused(undone, undone.error || "Impossible d’annuler.");
            setTickets((prev) => prev.map((t) => (t.id === ticket.id ? ticket : t)));
            flash("success", `Annulé : ${words.the} est revenue à son état d’avant.`);
          }),
      });
      return true;
    });

  const reopen = (ticket: Reclamation) =>
    run(async () => {
      const res = await reopenRequest(ticket.id);
      if (!res.success) return refused(res, res.error || `Impossible de rouvrir ${words.the}.`);
      setTickets((prev) => [
        ...prev.filter((t) => t.id !== ticket.id),
        { ...ticket, status: "OPEN", assigned_staff_id: null, assigned_to: undefined, acknowledged_at: undefined, resolved_at: undefined, resolved_by_staff_id: null, resolution_note: null, reopened_at: new Date().toISOString() },
      ]);
      flash("success", `${roomNameOf(ticket)} : ${words.one} rouverte, elle revient « À prendre ».`);
    });

  const advanceRoom = (room: HotelRoom) =>
    run(async () => {
      const next = NEXT_CLEANING[room.cleaning_status] ?? "DIRTY";
      // applies only if the room is still in the state shown (lib/server/clash.ts)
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

  /** Rooms back in the list as they were (an undo), in room order. */
  const putBack = (back: HotelRoom[]) =>
    setRooms((prev) => {
      const ids = new Set(back.map((r) => r.id));
      return [...prev.filter((r) => !ids.has(r.id)), ...back].sort((a, b) => a.room_number.localeCompare(b.room_number, "fr", { numeric: true }));
    });

  /** The ticked rooms to one state at once (« Propre » takes them off the list), with « Annuler ». */
  const setPickedRooms = (status: HotelRoom["cleaning_status"]) =>
    run(async () => {
      const chosen = rooms.filter((r) => picked.has(r.id));
      if (!chosen.length) return;
      // only rooms still in the state shown change (lib/server/clash.ts)
      const res = await setRoomsCleaning(chosen.map((r) => ({ id: r.id, cleaning_status: r.cleaning_status })), status);
      if (!res.success) return refused(res, res.error || "Impossible de mettre à jour ces chambres.");
      const ids = new Set(res.data.before.map((r) => r.id));
      if (res.data.skipped) router.refresh(); // show what the others are now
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
                footer={me.staffId !== null && mainButton(ticket)}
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
  const tabs = [...(withRooms ? sections : sections.slice(0, 1)), { id: "history" as const, label: "Historique" }];
  const detail = tickets.find((t) => t.id === detailId);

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
      <TabBar label={title} tabs={tabs} value={section} onChange={setSection} />
      <div>
        {section === "requests" && (
          <div className="flex flex-col gap-6">
            {open.length === 0 && <EmptyState title={`Aucune ${words.one} ouverte`} description="Le service est à jour." />}
            {open.length > 0 && me.staffId !== null && group(`Mes ${words.many}`, mine, "Rien pour vous en ce moment.")}
            {open.length > 0 && group("À prendre", unassigned, "Rien à prendre.")}
            {me.lead && group("Reste de l’équipe", others)}
          </div>
        )}
        {section === "history" && <WorkHistory department={department} lead={me.lead} team={team} version={serverTickets} pending={isPending} onReopen={reopen} />}
        {section === "sent" && <SentInterventions tickets={sent} />}
        {section === "rooms" && can(rights, "rooms.service") && outOfService.length > 0 && (
          <div className="mb-6">
            <OutOfServiceRooms rooms={outOfService} underRepair={repairing} pending={isPending} onReturn={returnToService} />
          </div>
        )}
        {section === "rooms" &&
          (rooms.length ? (
            <ul className="flex flex-col gap-3">
              {rooms.map((room) => {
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
          ) : (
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

      {/* phone: within the thumb's reach, above the tab bar; it leaves its place to the ticked rooms' bar */}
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
            <RequestPhotos requestId={detail.id} />
            {detail.status !== "RESOLVED" && (
              <div className="flex flex-col gap-2">
                {me.staffId !== null && mainButton(detail, () => setDetailId(null))}
                {me.lead && (
                  <Button
                    variant="outline"
                    size="lg"
                    className="w-full justify-center"
                    disabled={isPending}
                    onClick={() => {
                      setDetailId(null);
                      setChoosing({ ticket: detail, step: stepOf(detail) });
                    }}
                  >
                    {stepOf(detail) === "take" ? "Confier à…" : "Résolue par…"}
                  </Button>
                )}
              </div>
            )}
          </div>
        )}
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
        title={choosing?.step === "take" ? `Confier ${words.the}` : "Résolue par qui ?"}
        description={
          choosing
            ? `${roomNameOf(choosing.ticket)} · ${catalog.label(choosing.ticket)}. Votre nom reste enregistré comme la personne qui a fait l’action.`
            : undefined
        }
      >
        <ul className="flex flex-col gap-1">
          {team.map((member) => (
            <li key={member.id}>
              <button
                type="button"
                disabled={isPending}
                onClick={() => {
                  if (!choosing) return;
                  const forMember = member.id === me.staffId ? undefined : member;
                  if (choosing.step === "take") act(choosing.ticket, forMember);
                  else setResolving({ ticket: choosing.ticket, forMember });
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
