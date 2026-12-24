"use client";

import { useRouter } from "next/navigation";
import { useMemo, useState, type ReactNode } from "react";
import { BedDouble, CalendarRange, CheckCircle2, ClipboardList, Hand, Inbox, KeyRound, RotateCcw, UserRoundCheck, UsersRound, Wrench } from "lucide-react";
import { TeamAccountsSheet } from "@/components/features/work/TeamAccountsSheet";
import { SentInterventions } from "@/components/features/work/SentInterventions";
import { ReportFaultSheet } from "@/components/features/work/ReportFault";
import { useRights } from "@/components/app/RightsProvider";
import { can } from "@/lib/permissions";
import type { Role } from "@/lib/roles";
import type { HotelRoom, Reclamation } from "@/utils/roomsData";
import type { TeamMember } from "@/lib/server/workspace";
import { ResponsiveSheet } from "@/components/app/ResponsiveSheet";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { EmptyState, PageStack, Panel } from "@/components/features/Panel";
import { ChefBadge, PriorityBadge, TicketStatusBadge, ToneBadge } from "@/components/features/StatusBadges";
import { DeadlineBadge } from "@/components/features/DeadlineBadge";
import { useNow } from "@/hooks/useNow";
import { useActions, useSyncedState } from "@/hooks/useActions";
import { avatarSrc } from "@/lib/avatar";
import { formatIncidentDate, plural } from "@/lib/format";
import { useBlocks, useJobs, useProblems } from "@/components/app/HotelLists";
import { categoryIcon } from "@/lib/icons";
import { CLEANING_LABEL, CLEANING_TONE, NEXT_CLEANING, roomLocation, skippedRoomsNote } from "@/lib/rooms";
import { kindWords } from "@/lib/request-kinds";
import { minutesLate, TICKET_PRIORITY } from "@/lib/tickets";
import { cn } from "@/lib/utils";
import { cycleRoomCleaning, reopenRequest } from "@/app/actions";
import { resolveRequest, takeRequest } from "@/app/work-actions";
import { setRoomsCleaning, undoRequestStatus, undoRoomsCleaning } from "@/app/bulk-actions";
import { Segmented } from "@/components/features/Forms";
import { TabBar } from "@/components/ui/tab-bar";
import { SelectionBar } from "@/components/ui/selection-bar";
import { RequestPhotosDisclosure } from "@/components/features/RequestPhotos";

type ListId = "mine" | "open" | "team";
type SectionId = "requests" | "sent" | "rooms";
type Step = "take" | "resolve";

const byUrgency = (a: Reclamation, b: Reclamation) =>
  (TICKET_PRIORITY[a.priority]?.order ?? 9) - (TICKET_PRIORITY[b.priority]?.order ?? 9) || (a.created_at ?? "").localeCompare(b.created_at ?? "");

/**
 * A team's workspace, made for a phone: « Mes demandes » (assigned to me), « À
 * prendre » (nobody has them yet), and for a team lead « Équipe » (everything open in
 * the service, with the choice of who it is done for). Housekeeping also gets the
 * interventions it sent to maintenance and the rooms to clean. Each change shows at once
 * and is confirmed by the server.
 */
export function WorkspaceView({
  title,
  department,
  tickets: serverTickets,
  sent = [],
  rooms: serverRooms,
  team,
  me,
  accounts = null,
  withRooms,
}: {
  title: string;
  /** The service it works on: its requests are interventions, demandes or réclamations. */
  department: string;
  tickets: Reclamation[];
  /** The interventions this person sent to maintenance. */
  sent?: Reclamation[];
  rooms: HotelRoom[];
  team: TeamMember[];
  me: { staffId: number | null; lead: boolean };
  /** The service whose accounts they manage, and the access they may give; null: none. */
  accounts?: { department: string; role: Role } | null;
  withRooms: boolean;
}) {
  const router = useRouter();
  const { run, refused, flash, isPending } = useActions();
  const canReport = can(useRights(), "requests.report");
  /** « Nouvelle intervention » is open: for this room number, or "" to type it. */
  const [reporting, setReporting] = useState<string | null>(null);
  const [managing, setManaging] = useState(false);
  const catalog = useProblems();
  const jobs = useJobs();
  const blocks = useBlocks();
  const [tickets, setTickets] = useSyncedState(serverTickets);
  const [rooms, setRooms] = useSyncedState(serverRooms);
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
  const [tab, setTab] = useState<ListId>(me.staffId ? "mine" : "team");
  /** The request a team lead is choosing a person for. */
  const [choosing, setChoosing] = useState<{ ticket: Reclamation; step: Step } | null>(null);

  const open = useMemo(() => tickets.filter((t) => t.status !== "RESOLVED").sort(byUrgency), [tickets]);
  const mine = useMemo(() => open.filter((t) => me.staffId !== null && t.assigned_staff_id === me.staffId), [open, me.staffId]);
  const unassigned = useMemo(() => open.filter((t) => !t.assigned_staff_id), [open]);
  const doneToday = tickets.length - open.length;
  const now = useNow();
  const late = open.filter((t) => minutesLate(t, now) != null).length;
  /** Resolved since yesterday, newest first: what a team lead can reopen. */
  const resolved = useMemo(() => tickets.filter((t) => t.status === "RESOLVED").sort((a, b) => Date.parse(b.resolved_at ?? "") - Date.parse(a.resolved_at ?? "")), [tickets]);
  /** The resolved request whose « Rouvrir » asks for a second click. */
  const [reopening, setReopening] = useState<number | null>(null);
  const chef = team.find((m) => m.is_supervisor);
  const teamById = useMemo(() => new Map(team.map((m) => [m.id, m])), [team]);

  const act = (ticket: Reclamation, step: Step, forMember?: TeamMember) =>
    run(async () => {
      const res = step === "take" ? await takeRequest(ticket.id, forMember?.id) : await resolveRequest(ticket.id, forMember?.id);
      if (!res.success) return refused(res, res.error || "Action impossible.");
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
      flash("success", step === "take" ? `Chambre ${ticket.room?.room_number ?? ""} : prise en charge${who}.` : `Chambre ${ticket.room?.room_number ?? ""} : résolue${who}.`, {
        label: "Annuler",
        onClick: () =>
          run(async () => {
            const undone = await undoRequestStatus([before]);
            if (!undone.success) return refused(undone, undone.error || "Impossible d’annuler.");
            setTickets((prev) => prev.map((t) => (t.id === ticket.id ? ticket : t)));
            flash("success", `Annulé : chambre ${ticket.room?.room_number ?? ""}, ${words.the} est revenue à son état d’avant.`);
          }),
      });
    });

  const reopen = (ticket: Reclamation) =>
    run(async () => {
      setReopening(null);
      const res = await reopenRequest(ticket.id);
      if (!res.success) return refused(res, res.error || `Impossible de rouvrir ${words.the}.`);
      setTickets((prev) =>
        prev.map((t) =>
          t.id === ticket.id
            ? { ...t, status: "OPEN", assigned_staff_id: null, assigned_to: undefined, acknowledged_at: undefined, resolved_at: undefined, resolved_by_staff_id: null, reopened_at: new Date().toISOString() }
            : t
        )
      );
      flash("success", `Chambre ${ticket.room?.room_number ?? ""} : ${words.one} rouverte, elle revient « À prendre ».`);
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

  const card = (ticket: Reclamation, showAssignee: boolean) => {
    const Icon = categoryIcon(ticket.category);
    const step: Step = ticket.status === "OPEN" ? "take" : "resolve";
    const member = ticket.assigned_staff_id ? teamById.get(ticket.assigned_staff_id) : undefined;
    const assignee = member?.full_name ?? ticket.assigned_to?.full_name ?? null;
    return (
      <li key={ticket.id} className="rounded-xl border border-border bg-surface p-3 shadow-card sm:p-4">
        {/* inside a panel already: on a phone, less padding and a smaller icon leave the text its width */}
        <div className="flex items-start gap-2.5 sm:gap-3">
          <span className="grid size-8 shrink-0 place-items-center rounded-lg bg-surface-hover text-fg-muted sm:size-10">
            <Icon className="size-4 sm:size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-base font-semibold tracking-tight">Chambre {ticket.room?.room_number ?? "?"}</span>
              <PriorityBadge priority={ticket.priority} />
              {ticket.status !== "OPEN" && <TicketStatusBadge status={ticket.status} />}
              <DeadlineBadge ticket={ticket} />
            </p>
            <p className="mt-0.5 text-sm text-fg-secondary">
              {catalog.label(ticket)} · <span className="text-fg-muted">{formatIncidentDate(ticket.created_at).relative}, {formatIncidentDate(ticket.created_at).time}</span>
            </p>
            {ticket.description && <p className="mt-2 text-sm text-fg">{ticket.description}</p>}
            <RequestPhotosDisclosure requestId={ticket.id} />
            {showAssignee && (
              <p className="mt-2 flex items-center gap-2 text-sm text-fg-muted">
                {assignee ? (
                  <>
                    <Avatar src={avatarSrc({ username: member?.username ?? ticket.assigned_to?.username, staffId: ticket.assigned_staff_id })} name={assignee} className="size-6 text-xs" /> {assignee}
                  </>
                ) : (
                  "Personne ne l’a encore prise"
                )}
              </p>
            )}
          </div>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          {me.staffId !== null && (
            <Button
              variant={step === "take" ? "primary" : "secondary"}
              size="touch"
              className="flex-1 justify-center"
              disabled={isPending}
              onClick={() => act(ticket, step)}
              leftIcon={step === "take" ? <Hand className="size-4" aria-hidden /> : <CheckCircle2 className="size-4" aria-hidden />}
            >
              {step === "take" ? "Prendre en charge" : "Marquer résolue"}
            </Button>
          )}
          {me.lead && (
            <Button variant="outline" size="touch" className="flex-1 justify-center" disabled={isPending} onClick={() => setChoosing({ ticket, step })} leftIcon={<UserRoundCheck className="size-4" aria-hidden />}>
              {step === "take" ? "Confier à…" : "Résolue par…"}
            </Button>
          )}
        </div>
      </li>
    );
  };

  const list = (items: Reclamation[], showAssignee: boolean, empty: { title: string; description: string }) =>
    items.length ? <ul className="flex flex-col gap-3">{items.map((t) => card(t, showAssignee))}</ul> : <EmptyState icon={<Inbox />} title={empty.title} description={empty.description} />;

  const tabs = [
    ...(me.staffId !== null ? [{ id: "mine" as const, label: `Mes ${words.many}`, icon: <ClipboardList aria-hidden />, badge: mine.length || undefined }] : []),
    { id: "open", label: "À prendre", icon: <Hand aria-hidden />, badge: unassigned.length || undefined },
    ...(me.lead ? [{ id: "team" as const, label: "Équipe", icon: <UsersRound aria-hidden />, badge: open.length || undefined }] : []),
  ] satisfies { id: ListId; label: string; icon: ReactNode; badge?: number }[];
  const sections: { id: SectionId; label: string; icon: ReactNode; badge?: number }[] = [
    { id: "requests", label: words.plural, icon: <ClipboardList aria-hidden />, badge: open.length },
    ...(canReport ? [{ id: "sent" as const, label: "Interventions", icon: <Wrench aria-hidden />, badge: sent.filter((t) => t.status !== "RESOLVED").length }] : []),
    { id: "rooms", label: "Chambres", icon: <BedDouble aria-hidden />, badge: rooms.length },
  ];

  const shown = section === "requests" ? tab : null;

  return (
    <PageStack>
      <Panel
        title={title}
        description={`${plural(open.length, `${words.one} ouverte`, `${words.many} ouvertes`)} dans le service${late ? ` · ${late} en retard` : ""} · ${plural(doneToday, "résolue", "résolues")} depuis hier`}
        icon={<ClipboardList />}
        actions={
          (canReport || me.lead) && (
            <>
              {canReport && (
                <Button variant="outline" size="touch" onClick={() => setReporting("")} leftIcon={<Wrench className="size-4" aria-hidden />}>
                  Nouvelle intervention
                </Button>
              )}
              {/* a team lead: who works when in the service */}
              {me.lead && (
                <ButtonLink href="/planning" variant="outline" size="touch" leftIcon={<CalendarRange className="size-4" aria-hidden />}>
                  Emploi du temps de l’équipe
                </ButtonLink>
              )}
              {accounts && (
                <Button variant="outline" size="touch" onClick={() => setManaging(true)} leftIcon={<KeyRound className="size-4" aria-hidden />}>
                  Comptes de l’équipe
                </Button>
              )}
            </>
          )
        }
      >
        <p className="mb-4 flex min-w-0 items-center gap-2 text-sm">
          {chef ? (
            <>
              <Avatar src={avatarSrc({ username: chef.username, staffId: chef.id })} name={chef.full_name} className="size-6 text-xs" />
              <span className="truncate font-medium text-fg">
                {chef.full_name}
                {chef.id === me.staffId && " (vous)"}
              </span>
              <ChefBadge />
            </>
          ) : (
            <span className="text-fg-muted">Aucun chef de service</span>
          )}
        </p>
        {withRooms ? (
          <>
            <TabBar label={title} tabs={sections} value={section} onChange={setSection} className="mb-4" />
            {/* the team's count is already on the section's own tab */}
            {section === "requests" && tabs.length > 1 && (
              <div className="mb-4">
                <Segmented label={words.plural} hideLabel value={tab} onChange={setTab} options={tabs.map((t) => ({ value: t.id, label: t.badge && t.id !== "team" ? `${t.label} (${t.badge})` : t.label }))} />
              </div>
            )}
          </>
        ) : (
          <TabBar label={title} tabs={tabs} value={tab} onChange={setTab} className="mb-4" />
        )}
        {shown === "mine" && list(mine, false, { title: "Rien pour vous en ce moment", description: "Les " + words.many + " que vous prenez en charge, ou qu’on vous confie, apparaissent ici." })}
        {shown === "open" && list(unassigned, false, { title: `Aucune ${words.one} à prendre`, description: `Toutes les ${words.many} du service ont quelqu’un.` })}
        {shown === "team" && list(open, true, { title: `Aucune ${words.one} ouverte`, description: "Le service est à jour." })}
        {shown === "team" && me.lead && resolved.length > 0 && (
          <section aria-label="Résolues depuis hier" className="mt-5">
            <h3 className="mb-2 text-xs font-medium text-fg-muted">Résolues depuis hier · à rouvrir si le problème revient</h3>
            <ul className="flex flex-col divide-y divide-border rounded-xl border border-border">
              {resolved.map((ticket) => {
                const at = formatIncidentDate(ticket.resolved_at);
                return (
                  <li key={ticket.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 px-3 py-2.5">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium">
                        Chambre {ticket.room?.room_number ?? "?"} · {catalog.label(ticket)}
                      </p>
                      <p className="truncate text-xs text-fg-muted">
                        Résolue {at.relative.toLowerCase()}, {at.time}
                        {ticket.resolved_by?.full_name ? ` par ${ticket.resolved_by.full_name}` : ""}
                      </p>
                    </div>
                    <Button
                      variant={reopening === ticket.id ? "primary" : "outline"}
                      size="sm"
                      disabled={isPending}
                      onClick={() => (reopening === ticket.id ? reopen(ticket) : setReopening(ticket.id))}
                      leftIcon={<RotateCcw className="size-3.5" aria-hidden />}
                    >
                      {reopening === ticket.id ? "Confirmer : rouvrir" : "Rouvrir"}
                    </Button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}
        {section === "sent" && <SentInterventions tickets={sent} />}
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
                        <Button variant="outline" size="touch" className="w-10 justify-center px-0" title="Nouvelle intervention" aria-label={`Nouvelle intervention, chambre ${room.room_number}`} onClick={() => setReporting(room.room_number)}>
                          <Wrench className="size-4" aria-hidden />
                        </Button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState icon={<BedDouble />} title="Toutes les chambres sont propres" description="Une chambre apparaît ici dès qu’elle est à nettoyer." />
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
      </Panel>

      {canReport && <ReportFaultSheet open={reporting !== null} onOpenChange={(isOpen) => !isOpen && setReporting(null)} room={reporting || undefined} />}

      <ResponsiveSheet
        open={choosing !== null}
        onOpenChange={(isOpen) => !isOpen && setChoosing(null)}
        title={choosing?.step === "take" ? `Confier ${words.the}` : "Résolue par qui ?"}
        description={
          choosing
            ? `Chambre ${choosing.ticket.room?.room_number ?? ""} · ${catalog.label(choosing.ticket)}. Votre nom reste enregistré comme la personne qui a fait l’action.`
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
                  act(choosing.ticket, choosing.step, member.id === me.staffId ? undefined : member);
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
      {accounts && <TeamAccountsSheet open={managing} onOpenChange={setManaging} department={accounts.department} role={accounts.role} team={team} staffId={me.staffId} />}
    </PageStack>
  );
}
