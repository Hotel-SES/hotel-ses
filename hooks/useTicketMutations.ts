"use client";

import { useCallback } from "react";
import type { HotelRoom, Reclamation, Staff } from "@/utils/roomsData";
import type { NewTicketInput, PastIncidentInput, ProblemChoice } from "@/components/features/Forms";
import {
  acknowledgeReclamation,
  createHistoricalReclamation,
  createRapidReclamation,
  deleteReclamation,
  reopenRequest,
  resolveReclamation,
  updateReclamation,
} from "@/app/actions";
import { acknowledgeRequests, resolveRequests, undoRequestStatus } from "@/app/bulk-actions";
import { requestSeen, type RequestStatusFields } from "@/lib/tickets";
import { plural } from "@/lib/format";
import { kindWords } from "@/lib/request-kinds";
import type { HotelState } from "./useHotelState";
import { useProblems } from "@/components/app/HotelLists";

/**
 * Every ticket write a portal can make, implemented once (was copied in all three
 * portals, with drift: some new tickets lacked their room number, one resolve always
 * reported success). `actor` names the portal in the default description of new tickets.
 *
 * - acknowledge / resolve: optimistic, reverted (with a message) if the server refuses.
 * - createTicket / recordPast: for any room (quick-dispatch sheets) and, bound to the
 *   open room detail, createInSelectedRoom / recordInSelectedRoom.
 *   New tickets are added to the list with their room number, so they show and are
 *   searchable at once, before the realtime refresh.
 */
/** What the request editor can change (status has its own actions). */
export type TicketEditInput = ProblemChoice & { priority: Reclamation["priority"]; description: string };

export function useTicketMutations(p: HotelState, actor: string) {
  const { run, runForResult, refused, setTickets, flash, selectedRoom } = p;
  const problems = useProblems();

  /**
   * « Annuler » after a status change: the server puts the requests back as they were
   * (`before`, only one's own recent change), then the rows show their old state.
   */
  const undoStatus = useCallback(
    (before: RequestStatusFields[], rows: Reclamation[]) =>
      run(async () => {
        const res = await undoRequestStatus(before);
        if (!res.success) return refused(res, res.error || "Impossible d’annuler.");
        const old = new Map(rows.map((t) => [t.id, t]));
        setTickets((prev) => prev.map((t) => old.get(t.id) ?? t));
        flash("success", rows.length > 1 ? `Annulé : les ${rows.length} requêtes sont revenues à leur état d’avant.` : "Annulé : la requête est revenue à son état d’avant.");
      }),
    [run, refused, setTickets, flash]
  );

  const updateTicket = useCallback(
    (id: number, patch: Partial<Reclamation>, action: () => Promise<{ success: boolean; data?: unknown; error?: string; stale?: true }>, ok: string, fail: string) =>
      // optimistic patch inside `run`, so nothing changes on screen when the action is refused (offline)
      run(async () => {
        let previous: Reclamation | undefined;
        setTickets((prev) =>
          prev.map((t) => {
            if (t.id !== id) return t;
            previous = t;
            return { ...t, ...patch };
          })
        );
        const res = await action();
        const before = previous;
        if (res.success) {
          // a status change returns what it replaced: offer to put it back
          const replaced = (res.data as { before?: RequestStatusFields | null } | undefined)?.before;
          return flash("success", ok, replaced && before ? { label: "Annuler", onClick: () => undoStatus([replaced], [before]) } : undefined);
        }
        if (before) setTickets((prev) => prev.map((t) => (t.id === id ? before : t)));
        refused(res, fail);
      }),
    [run, refused, setTickets, flash, undoStatus]
  );

  /** Takes or resolves the selected requests at once, with « Annuler ». */
  const bulkStatus = useCallback(
    (ids: number[], step: "acknowledge" | "resolve") =>
      run(async () => {
        const wanted = new Set(ids);
        // the rows as they were (a map: an updater may run twice)
        const rows = new Map<number, Reclamation>();
        const patch: Partial<Reclamation> = step === "acknowledge" ? { status: "IN_PROGRESS" } : { status: "RESOLVED", resolved_at: new Date().toISOString() };
        setTickets((prev) =>
          prev.map((t) => {
            if (!wanted.has(t.id) || t.status === "RESOLVED" || (step === "acknowledge" && t.status !== "OPEN")) return t;
            rows.set(t.id, t);
            return { ...t, ...patch };
          })
        );
        const res = step === "acknowledge" ? await acknowledgeRequests(ids) : await resolveRequests(ids);
        if (!res.success) {
          setTickets((prev) => prev.map((t) => rows.get(t.id) ?? t));
          return flash("danger", res.error || "Impossible de mettre à jour ces requêtes.");
        }
        const changed = res.data.before;
        const done = step === "acknowledge" ? "prise(s) en charge" : "résolue(s)";
        flash("success", `${plural(changed.length, "requête")} ${done.replace("(s)", changed.length > 1 ? "s" : "")}.`, {
          label: "Annuler",
          onClick: () => undoStatus(changed, changed.flatMap((c) => rows.get(c.id) ?? [])),
        });
      }),
    [run, setTickets, flash, undoStatus]
  );
  const bulkAcknowledge = useCallback((ids: number[]) => bulkStatus(ids, "acknowledge"), [bulkStatus]);
  const bulkResolve = useCallback((ids: number[]) => bulkStatus(ids, "resolve"), [bulkStatus]);

  const acknowledge = useCallback(
    (id: number) => updateTicket(id, { status: "IN_PROGRESS" }, () => acknowledgeReclamation(id), "Requête passée en cours.", "Impossible de mettre à jour la requête."),
    [updateTicket]
  );

  const resolve = useCallback(
    (id: number) =>
      updateTicket(
        id,
        { status: "RESOLVED", resolved_at: new Date().toISOString() },
        () => resolveReclamation(id),
        "Requête résolue.",
        "Impossible de résoudre la requête."
      ),
    [updateTicket]
  );

  /** « Rouvrir »: back to « À prendre », with nobody on it. */
  const reopen = useCallback(
    (id: number) =>
      updateTicket(
        id,
        { status: "OPEN", assigned_staff_id: null, assigned_to: undefined, resolved_at: undefined, resolved_by_staff_id: null, resolved_by: null, reopened_at: new Date().toISOString() },
        () => reopenRequest(id),
        "Requête rouverte : elle revient « À prendre » dans son service.",
        "Impossible de rouvrir la requête."
      ),
    [updateTicket]
  );

  /** Edits subject, priority, details and assignee; the row shows the change at once. Saved only if `ticket` (as on screen) is still current. */
  const editTicket = useCallback(
    (ticket: Reclamation, input: TicketEditInput, assignee: Pick<Staff, "id" | "full_name" | "role"> | null) =>
      updateTicket(
        ticket.id,
        {
          department: input.department,
          category: input.category,
          other_problem: input.otherProblem,
          priority: input.priority,
          description: input.description,
          assigned_staff_id: assignee?.id ?? null,
          assigned_to: assignee ? { full_name: assignee.full_name, role: assignee.role } : undefined,
        },
        () => updateReclamation(ticket.id, { ...input, assignedStaffId: assignee?.id ?? null }, requestSeen(ticket)),
        "Requête mise à jour.",
        "Impossible de mettre à jour la requête."
      ),
    [updateTicket]
  );

  /** Removes the request at once; puts it back in place if the server refuses (also when `ticket`, as on screen, changed since). */
  const deleteTicket = useCallback(
    (ticket: Reclamation) =>
      run(async () => {
        const id = ticket.id;
        let removed: { ticket: Reclamation; index: number } | undefined;
        setTickets((prev) => {
          const index = prev.findIndex((t) => t.id === id);
          if (index >= 0) removed = { ticket: prev[index], index };
          return prev.filter((t) => t.id !== id);
        });
        const res = await deleteReclamation(id, requestSeen(ticket));
        if (res.success) return flash("success", "Requête supprimée.");
        const back = removed;
        if (back) setTickets((prev) => [...prev.slice(0, back.index), back.ticket, ...prev.slice(back.index)]);
        refused(res, "Impossible de supprimer la requête.");
      }),
    [run, refused, setTickets, flash]
  );

  /** Adds the created ticket to the list, with its room number. */
  const addTicket = useCallback(
    (room: HotelRoom, data: unknown) => setTickets((prev) => [{ ...(data as Reclamation), room: { room_number: room.room_number } }, ...prev]),
    [setTickets]
  );

  const createTicket = useCallback(
    (room: HotelRoom, input: NewTicketInput) =>
      runForResult(async () => {
        const res = await createRapidReclamation({
          roomId: room.id,
          department: input.department,
          category: input.category,
          otherProblem: input.otherProblem,
          description: input.description || `${problems.label({ category: input.category, other_problem: input.otherProblem })} (signalé par ${actor})`,
          priority: input.priority,
          isConfidential: false,
        });
        if (res.success && res.data) addTicket(room, res.data);
        flash(res.success ? "success" : "danger", res.success ? `${kindWords(input.department).label} créée pour la chambre ${room.room_number}.` : res.error || "Impossible de créer la requête.");
        return Boolean(res.success);
      }),
    [runForResult, addTicket, flash, actor, problems]
  );

  const recordPast = useCallback(
    (room: HotelRoom, input: PastIncidentInput) =>
      runForResult(async () => {
        const res = await createHistoricalReclamation({
          roomId: room.id,
          department: input.department,
          category: input.category,
          otherProblem: input.otherProblem,
          description: input.description || `Incident passé (${problems.label({ category: input.category, other_problem: input.otherProblem })}) enregistré par ${actor}`,
          status: input.status,
          createdAt: input.createdAt,
          isConfidential: false,
        });
        if (res.success && res.data) addTicket(room, res.data);
        flash(res.success ? "success" : "danger", res.success ? `Incident passé enregistré pour la chambre ${room.room_number}.` : res.error || "Impossible d’enregistrer l’incident.");
        return Boolean(res.success);
      }),
    [runForResult, addTicket, flash, actor, problems]
  );

  const createInSelectedRoom = useCallback(
    async (input: NewTicketInput) => (selectedRoom ? createTicket(selectedRoom, input) : false),
    [selectedRoom, createTicket]
  );
  const recordInSelectedRoom = useCallback(
    async (input: PastIncidentInput) => (selectedRoom ? recordPast(selectedRoom, input) : false),
    [selectedRoom, recordPast]
  );

  return { acknowledge, resolve, reopen, bulkAcknowledge, bulkResolve, editTicket, deleteTicket, createTicket, recordPast, createInSelectedRoom, recordInSelectedRoom };
}
