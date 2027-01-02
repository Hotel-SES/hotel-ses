"use client";

import { useCallback } from "react";
import { useRouter } from "next/navigation";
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
import { sendPhotos } from "@/lib/send-photos";
import { kindWords } from "@/lib/request-kinds";
import type { HotelState } from "./useHotelState";

export type TicketEditInput = ProblemChoice & { priority: Reclamation["priority"]; description: string };

export function useTicketMutations(p: HotelState) {
  const { run, runForResult, refused, setTickets, flash, selectedRoom } = p;
  const router = useRouter();

  const undoStatus = useCallback(
    (before: RequestStatusFields[], rows: Reclamation[]) =>
      run(async () => {
        const res = await undoRequestStatus(before);
        if (!res.success) return refused(res, res.error || "Impossible d’annuler.");
        const old = new Map(rows.map((t) => [t.id, t]));
        setTickets((prev) => prev.map((t) => old.get(t.id) ?? t));
        flash("success", rows.length > 1 ? `Annulé : les ${rows.length} sont revenues à leur état d’avant.` : "Annulé : tout est comme avant.");
      }),
    [run, refused, setTickets, flash]
  );

  const updateTicket = useCallback(
    (id: number, patch: Partial<Reclamation>, action: () => Promise<{ success: boolean; data?: unknown; error?: string; stale?: true }>, ok: string, fail: string) =>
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
          const replaced = (res.data as { before?: RequestStatusFields | null } | undefined)?.before;
          return flash("success", ok, replaced && before ? { label: "Annuler", onClick: () => undoStatus([replaced], [before]) } : undefined);
        }
        if (before) setTickets((prev) => prev.map((t) => (t.id === id ? before : t)));
        refused(res, fail);
      }),
    [run, refused, setTickets, flash, undoStatus]
  );

  const bulkStatus = useCallback(
    (ids: number[], step: "acknowledge" | "resolve", note = "") =>
      run(async () => {
        const wanted = new Set(ids);
        const rows = new Map<number, Reclamation>();
        const patch: Partial<Reclamation> = step === "acknowledge" ? { status: "IN_PROGRESS" } : { status: "RESOLVED", resolved_at: new Date().toISOString(), resolution_note: note };
        setTickets((prev) =>
          prev.map((t) => {
            if (!wanted.has(t.id) || t.status === "RESOLVED" || (step === "acknowledge" && t.status !== "OPEN")) return t;
            rows.set(t.id, t);
            return { ...t, ...patch };
          })
        );
        const res = step === "acknowledge" ? await acknowledgeRequests(ids) : await resolveRequests(ids, note);
        if (!res.success) {
          setTickets((prev) => prev.map((t) => rows.get(t.id) ?? t));
          return flash("danger", res.error || "Impossible de mettre à jour la sélection.");
        }
        const changed = res.data.before;
        const done = step === "acknowledge" ? "prise(s) en charge" : "résolue(s)";
        flash("success", `${changed.length} ${done.replace("(s)", changed.length > 1 ? "s" : "")}.`, {
          label: "Annuler",
          onClick: () => undoStatus(changed, changed.flatMap((c) => rows.get(c.id) ?? [])),
        });
      }),
    [run, setTickets, flash, undoStatus]
  );
  const bulkAcknowledge = useCallback((ids: number[]) => bulkStatus(ids, "acknowledge"), [bulkStatus]);
  const bulkResolve = useCallback((ids: number[], note: string) => bulkStatus(ids, "resolve", note), [bulkStatus]);

  const acknowledge = useCallback(
    (id: number) => updateTicket(id, { status: "IN_PROGRESS" }, () => acknowledgeReclamation(id), "Passée en cours.", "Impossible de la mettre à jour."),
    [updateTicket]
  );

  const resolve = useCallback(
    (id: number, note: string) =>
      updateTicket(
        id,
        { status: "RESOLVED", resolved_at: new Date().toISOString(), resolution_note: note },
        () => resolveReclamation(id, note),
        "Résolue.",
        "Impossible de la marquer résolue."
      ),
    [updateTicket]
  );

  const reopen = useCallback(
    (id: number) =>
      updateTicket(
        id,
        { status: "OPEN", assigned_staff_id: null, assigned_to: undefined, resolved_at: undefined, resolved_by_staff_id: null, resolved_by: null, resolution_note: null, reopened_at: new Date().toISOString() },
        () => reopenRequest(id),
        "Rouverte : elle revient « À prendre » dans son service.",
        "Impossible de la rouvrir."
      ),
    [updateTicket]
  );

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
        "Modifications enregistrées.",
        "Impossible de la mettre à jour."
      ),
    [updateTicket]
  );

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
        if (res.success) return flash("success", "Supprimée.");
        const back = removed;
        if (back) setTickets((prev) => [...prev.slice(0, back.index), back.ticket, ...prev.slice(back.index)]);
        refused(res, "Impossible de la supprimer.");
      }),
    [run, refused, setTickets, flash]
  );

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
          description: input.description,
          priority: input.priority,
          isConfidential: false,
        });
        const photos = input.photos ?? [];
        const unsent = res.success ? await sendPhotos(res.data.id, "problem", photos) : null;
        if (res.success && res.data) addTicket(room, res.data);
        flash(res.success && !unsent ? "success" : "danger", res.success ? `${kindWords(input.department).label} créée pour la chambre ${room.room_number}.${unsent ? ` ${unsent}` : ""}` : res.error || "Impossible de créer.", res.success && (unsent || !photos.length) ? { label: "Ajouter une photo", onClick: () => router.push(`/requests/${res.data.id}`) } : undefined);
        return Boolean(res.success);
      }),
    [runForResult, addTicket, flash, router]
  );

  const recordPast = useCallback(
    (room: HotelRoom, input: PastIncidentInput) =>
      runForResult(async () => {
        const res = await createHistoricalReclamation({
          roomId: room.id,
          department: input.department,
          category: input.category,
          otherProblem: input.otherProblem,
          description: input.description,
          status: input.status,
          createdAt: input.createdAt,
          isConfidential: false,
        });
        if (res.success && res.data) addTicket(room, res.data);
        flash(res.success ? "success" : "danger", res.success ? `Incident passé enregistré pour la chambre ${room.room_number}.` : res.error || "Impossible d’enregistrer l’incident.");
        return Boolean(res.success);
      }),
    [runForResult, addTicket, flash]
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
