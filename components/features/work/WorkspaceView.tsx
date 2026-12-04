"use client";

import { useMemo, useState } from "react";
import { BedDouble, CalendarRange, CheckCircle2, ClipboardList, Hand, Inbox, UserRoundCheck, UsersRound } from "lucide-react";
import type { HotelRoom, Reclamation } from "@/utils/roomsData";
import type { TeamMember } from "@/lib/server/workspace";
import { ResponsiveSheet } from "@/components/app/ResponsiveSheet";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { EmptyState, PageStack, Panel } from "@/components/features/Panel";
import { PriorityBadge, TicketStatusBadge, ToneBadge } from "@/components/features/StatusBadges";
import { useActions, useSyncedState } from "@/hooks/useActions";
import { avatarSrc } from "@/lib/avatar";
import { formatIncidentDate, plural } from "@/lib/format";
import { useBlocks, useJobs, useProblems } from "@/components/app/HotelLists";
import { categoryIcon } from "@/lib/icons";
import { CLEANING_LABEL, CLEANING_TONE, NEXT_CLEANING, roomLocation } from "@/lib/rooms";
import { TICKET_PRIORITY } from "@/lib/tickets";
import { cn } from "@/lib/utils";
import { cycleRoomCleaning } from "@/app/actions";
import { resolveRequest, takeRequest } from "@/app/work-actions";

type TabId = "mine" | "open" | "team" | "rooms";
type Step = "take" | "resolve";

const byUrgency = (a: Reclamation, b: Reclamation) =>
  (TICKET_PRIORITY[a.priority]?.order ?? 9) - (TICKET_PRIORITY[b.priority]?.order ?? 9) || (a.created_at ?? "").localeCompare(b.created_at ?? "");

/**
 * A team's workspace, made for a phone: « Mes demandes » (assigned to me), « À
 * prendre » (nobody has them yet), and for a team lead « Équipe » (everything open in
 * the service, with the choice of who it is done for). Housekeeping also gets the
 * rooms to clean. Each change shows at once and is confirmed by the server.
 */
export function WorkspaceView({
  title,
  tickets: serverTickets,
  rooms: serverRooms,
  team,
  me,
  withRooms,
}: {
  title: string;
  tickets: Reclamation[];
  rooms: HotelRoom[];
  team: TeamMember[];
  me: { staffId: number | null; lead: boolean };
  withRooms: boolean;
}) {
  const { run, flash, isPending } = useActions();
  const catalog = useProblems();
  const jobs = useJobs();
  const blocks = useBlocks();
  const [tickets, setTickets] = useSyncedState(serverTickets);
  const [rooms, setRooms] = useSyncedState(serverRooms);
  const [tab, setTab] = useState<TabId>(me.staffId ? "mine" : "team");
  /** The request a team lead is choosing a person for. */
  const [choosing, setChoosing] = useState<{ ticket: Reclamation; step: Step } | null>(null);

  const open = useMemo(() => tickets.filter((t) => t.status !== "RESOLVED").sort(byUrgency), [tickets]);
  const mine = useMemo(() => open.filter((t) => me.staffId !== null && t.assigned_staff_id === me.staffId), [open, me.staffId]);
  const unassigned = useMemo(() => open.filter((t) => !t.assigned_staff_id), [open]);
  const doneToday = tickets.length - open.length;
  const teamById = useMemo(() => new Map(team.map((m) => [m.id, m])), [team]);

  const act = (ticket: Reclamation, step: Step, forMember?: TeamMember) =>
    run(async () => {
      const res = step === "take" ? await takeRequest(ticket.id, forMember?.id) : await resolveRequest(ticket.id, forMember?.id);
      if (!res.success) {
        flash("danger", res.error || "Action impossible.");
        return;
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
      flash("success", step === "take" ? `Chambre ${ticket.room?.room_number ?? ""} : prise en charge${who}.` : `Chambre ${ticket.room?.room_number ?? ""} : résolue${who}.`);
    });

  const advanceRoom = (room: HotelRoom) =>
    run(async () => {
      const next = NEXT_CLEANING[room.cleaning_status] ?? "DIRTY";
      const res = await cycleRoomCleaning(room.id, next);
      if (!res.success) {
        flash("danger", res.error || "Impossible de mettre à jour l’état de ménage.");
        return;
      }
      setRooms((prev) => (next === "CLEAN" ? prev.filter((r) => r.id !== room.id) : prev.map((r) => (r.id === room.id ? { ...r, cleaning_status: next } : r))));
      flash("success", `Chambre ${room.room_number} : ${CLEANING_LABEL[next].toLowerCase()}.`);
    });

  const card = (ticket: Reclamation, showAssignee: boolean) => {
    const Icon = categoryIcon(ticket.category);
    const step: Step = ticket.status === "OPEN" ? "take" : "resolve";
    const member = ticket.assigned_staff_id ? teamById.get(ticket.assigned_staff_id) : undefined;
    const assignee = member?.full_name ?? ticket.assigned_to?.full_name ?? null;
    return (
      <li key={ticket.id} className="rounded-xl border border-border bg-surface p-4 shadow-card">
        <div className="flex items-start gap-3">
          <span className="grid size-10 shrink-0 place-items-center rounded-lg bg-surface-hover text-fg-muted">
            <Icon className="size-5" aria-hidden />
          </span>
          <div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-center gap-x-2 gap-y-1">
              <span className="text-base font-semibold tracking-tight">Chambre {ticket.room?.room_number ?? "?"}</span>
              <PriorityBadge priority={ticket.priority} />
              {ticket.status !== "OPEN" && <TicketStatusBadge status={ticket.status} />}
            </p>
            <p className="mt-0.5 text-sm text-fg-secondary">
              {catalog.label(ticket)} · <span className="text-fg-muted">{formatIncidentDate(ticket.created_at).relative}, {formatIncidentDate(ticket.created_at).time}</span>
            </p>
            {ticket.description && <p className="mt-2 text-sm text-fg">{ticket.description}</p>}
            {showAssignee && (
              <p className="mt-2 flex items-center gap-2 text-sm text-fg-muted">
                {assignee ? (
                  <>
                    <Avatar src={avatarSrc({ username: member?.username ?? ticket.assigned_to?.username, staffId: ticket.assigned_staff_id })} name={assignee} className="size-6 text-[10px]" /> {assignee}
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
    ...(me.staffId !== null ? [{ id: "mine", label: "Les miennes", icon: <ClipboardList aria-hidden />, badge: mine.length || undefined }] : []),
    { id: "open", label: "À prendre", icon: <Hand aria-hidden />, badge: unassigned.length || undefined },
    ...(me.lead ? [{ id: "team", label: "Équipe", icon: <UsersRound aria-hidden />, badge: open.length || undefined }] : []),
    ...(withRooms ? [{ id: "rooms", label: "Chambres", icon: <BedDouble aria-hidden />, badge: rooms.length || undefined }] : []),
  ];

  return (
    <PageStack>
      <Panel
        title={title}
        description={`${plural(open.length, "demande ouverte", "demandes ouvertes")} dans le service · ${plural(doneToday, "résolue", "résolues")} depuis hier`}
        icon={<ClipboardList />}
        actions={
          // a team lead: who works when in the service
          me.lead && (
            <ButtonLink href="/planning" variant="outline" size="touch" leftIcon={<CalendarRange className="size-4" aria-hidden />}>
              Emploi du temps de l’équipe
            </ButtonLink>
          )
        }
      >
        {/* Equal columns, icon over label: up to four tabs fit a phone without scrolling sideways. */}
        <div role="tablist" aria-label={title} className="mb-4 grid gap-1 rounded-xl bg-surface-hover p-1" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id as TabId)}
              className={cn(
                "focus-ring relative flex min-h-14 flex-col items-center justify-center gap-1 rounded-lg px-1 text-xs font-medium transition-colors [&>svg]:size-5",
                tab === t.id ? "bg-surface text-fg shadow-card" : "text-fg-muted hover:text-fg"
              )}
            >
              {t.icon}
              <span className="max-w-full truncate">{t.label}</span>
              {t.badge ? (
                <span className="absolute right-1.5 top-1 grid min-w-5 place-items-center rounded-full bg-danger-solid px-1 text-[11px] font-semibold leading-5 text-white" aria-label={`${t.badge} à traiter`}>
                  {t.badge}
                </span>
              ) : null}
            </button>
          ))}
        </div>
        {tab === "mine" && list(mine, false, { title: "Rien pour vous en ce moment", description: "Les demandes que vous prenez en charge, ou qu’on vous confie, apparaissent ici." })}
        {tab === "open" && list(unassigned, false, { title: "Aucune demande à prendre", description: "Toutes les demandes du service ont quelqu’un." })}
        {tab === "team" && list(open, true, { title: "Aucune demande ouverte", description: "Le service est à jour." })}
        {tab === "rooms" &&
          (rooms.length ? (
            <ul className="flex flex-col gap-3">
              {rooms.map((room) => {
                const next = NEXT_CLEANING[room.cleaning_status] ?? "DIRTY";
                return (
                  <li key={room.id} className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface p-4 shadow-card">
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-2">
                        <span className="text-base font-semibold tracking-tight">Chambre {room.room_number}</span>
                        <ToneBadge tone={CLEANING_TONE[room.cleaning_status]}>{CLEANING_LABEL[room.cleaning_status]}</ToneBadge>
                      </p>
                      <p className="mt-0.5 text-sm text-fg-muted">
                        {roomLocation(room, blocks.label)} · {room.is_occupied ? "Occupée" : "Libre"}
                      </p>
                    </div>
                    <Button variant={next === "CLEAN" ? "primary" : "secondary"} size="touch" className="w-full justify-center sm:w-auto" disabled={isPending} onClick={() => advanceRoom(room)}>
                      Passer à : {CLEANING_LABEL[next]}
                    </Button>
                  </li>
                );
              })}
            </ul>
          ) : (
            <EmptyState icon={<BedDouble />} title="Toutes les chambres sont propres" description="Une chambre apparaît ici dès qu’elle est à nettoyer." />
          ))}
      </Panel>

      <ResponsiveSheet
        open={choosing !== null}
        onOpenChange={(isOpen) => !isOpen && setChoosing(null)}
        title={choosing?.step === "take" ? "Confier la demande" : "Résolue par qui ?"}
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
                  <span className="block truncate text-sm font-medium text-fg">
                    {member.full_name}
                    {member.id === me.staffId && " (vous)"}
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
