"use client";

import { useCallback, useMemo, useState } from "react";
import type { Staff } from "@/utils/roomsData";
import { StaffFormSheet } from "@/components/features/hr/StaffFormSheet";
import { TemporaryPasswordSheet, type HandOver } from "@/components/features/admin/TemporaryPasswordSheet";
import type { NewStaffInput } from "@/components/features/hr/staff";
import {
  anonymizeStaffRecord,
  createStaffMember,
  deleteStaffMember,
  markStaffAbsent,
  toggleStaffShift,
  undoStaffAbsence,
  updateStaffMember,
} from "@/app/actions";
import { plural } from "@/lib/format";
import { useSyncedState } from "./useActions";
import type { ConfirmRequest, PortalRunner } from "./useConfirm";

/** What an edit, a removal or an anonymisation saw of a record: what the list and form show (app/actions.ts StaffSeen). */
const staffSeen = (m: Staff) => ({ full_name: m.full_name, role: m.role, department: m.department, phone_number: m.phone_number ?? null, is_supervisor: m.is_supervisor === true });

/**
 * The staff directory: list, search and service filter, shift (undo), absence
 * (confirm + undo), removal, anonymisation and the add / edit form. A new employee
 * comes with their account: its temporary password is shown once after adding. Shared by the
 * RH and Administration portals. Render `formElement` once.
 */
export function useStaffDirectory(
  p: PortalRunner,
  staffList: Staff[],
  ask: (r: ConfirmRequest) => void,
  /** The signed-in person is an administrator (may give the « Administrateur » fonction). */
  isAdmin: boolean
) {
  const { run, runForResult, refused, flash, isPending } = p;
  const [staff, setStaff] = useSyncedState<Staff[]>(staffList);

  /* ───────────── list ───────────── */
  const onShiftCount = useMemo(() => staff.filter((s) => s.shift_status === "ON_SHIFT").length, [staff]);

  /* ───────────── shift: one click, reversible, so no confirmation, an undo instead ───────────── */
  const toggleShift = useCallback(
    (member: Staff) => {
      const apply = (m: Staff, undoable: boolean) =>
        run(async () => {
          const res = await toggleStaffShift(m.id, m.shift_status);
          if (res.success) {
            const next = m.shift_status === "ON_SHIFT" ? "OFF_SHIFT" : "ON_SHIFT";
            setStaff((prev) => prev.map((s) => (s.id === m.id ? { ...s, shift_status: next, is_present: next === "ON_SHIFT" } : s)));
            flash(
              "success",
              `${m.full_name} est désormais ${next === "ON_SHIFT" ? "en service" : "hors service"}.`,
              undoable ? { label: "Annuler", onClick: () => apply({ ...m, shift_status: next }, false) } : undefined
            );
          } else flash("danger", `Impossible de mettre à jour le service de ${m.full_name}.`);
        });
      apply(member, true);
    },
    [run, setStaff, flash]
  );

  /* ───────────── absence: confirmed, requests go back to the service, undo restores both ───────────── */
  const markAbsent = useCallback(
    async (member: Staff) => {
      const res = await markStaffAbsent(member.id);
      if (!res.success) return flash("danger", `Impossible de déclarer ${member.full_name} absent(e).`);
      const { previousShift, previousPresent, releasedTicketIds } = res.data;
      setStaff((prev) => prev.map((s) => (s.id === member.id ? { ...s, shift_status: "OFF_SHIFT", is_present: false } : s)));
      const detail = releasedTicketIds.length
        ? `${plural(releasedTicketIds.length, "requête remise", "requêtes remises")} à prendre dans son service.`
        : "Aucune requête ouverte.";
      const undo = () =>
        run(async () => {
          const back = await undoStaffAbsence(member.id, { shift: previousShift, present: previousPresent }, releasedTicketIds);
          if (back.success) {
            setStaff((prev) => prev.map((s) => (s.id === member.id ? { ...s, shift_status: previousShift, is_present: previousPresent } : s)));
            const taken = releasedTicketIds.length - back.data.returned;
            const kept = taken ? ` ${plural(taken, "requête prise", "requêtes prises")} entre-temps ${taken > 1 ? "restent" : "reste"} à qui l’a prise.` : "";
            flash("success", `Absence de ${member.full_name} annulée.${kept}`);
          } else flash("danger", `Impossible d’annuler l’absence de ${member.full_name}.`);
        });
      flash("success", `${member.full_name} déclaré(e) absent(e). ${detail}`, { label: "Annuler", onClick: undo });
    },
    [run, setStaff, flash]
  );

  const askAbsent = useCallback(
    (member: Staff) =>
      ask({
        title: "Déclarer absent",
        description: `Déclarer ${member.full_name} absent(e) aujourd’hui ? Ses requêtes ouvertes reviennent à son service, à prendre.`,
        confirmLabel: "Déclarer absent",
        tone: "primary",
        action: () => markAbsent(member),
      }),
    [ask, markAbsent]
  );

  const askRemove = useCallback(
    (member: Staff) =>
      ask({
        title: "Retirer l’employé",
        description: `Retirer ${member.full_name} du personnel ? Son compte est supprimé avec sa fiche et ses requêtes deviennent non assignées. Cette action est irréversible.`,
        confirmLabel: "Retirer",
        pendingLabel: "Retrait en cours",
        tone: "danger",
        action: async () => {
          const res = await deleteStaffMember(member.id, staffSeen(member));
          if (res.success) {
            setStaff((prev) => prev.filter((s) => s.id !== member.id));
            flash("success", `${member.full_name} a été retiré(e) de l’annuaire.`);
          } else refused(res, res.error || `Impossible de retirer ${member.full_name}.`);
        },
      }),
    [ask, setStaff, flash, refused]
  );

  /* ───────────── add / edit (one form) + anonymise ───────────── */
  const [form, setForm] = useState<{ open: boolean; member: Staff | null }>({ open: false, member: null });
  const [credentials, setCredentials] = useState<HandOver | null>(null);
  const takenUsernames = useMemo(() => staff.flatMap((s) => (s.username ? [s.username] : [])), [staff]);
  const openCreate = useCallback(() => setForm({ open: true, member: null }), []);
  const openEdit = useCallback((member: Staff) => setForm({ open: true, member }), []);
  const setFormOpen = useCallback((open: boolean) => setForm((f) => ({ ...f, open })), []);

  // Privacy policy: a former employee's record can be anonymised from the staff space.
  const askAnonymize = useCallback(
    (member: Staff) => {
      setForm((f) => ({ ...f, open: false }));
      ask({
        title: "Anonymiser la fiche",
        description: `Remplacer le nom de ${member.full_name} par « Ancien collaborateur », effacer son téléphone et supprimer son compte ? L’historique des requêtes est conservé. Cette action est irréversible.`,
        confirmLabel: "Anonymiser",
        pendingLabel: "Anonymisation",
        tone: "danger",
        action: async () => {
          const res = await anonymizeStaffRecord(member.id, staffSeen(member));
          if (res.success) {
            // as stored, so a later change to this record says what it saw truthfully
            setStaff((prev) =>
              prev.map((s) => (s.id === member.id ? { ...s, full_name: "Ancien collaborateur", phone_number: undefined, skill_tags: [], shift_status: "OFF_SHIFT", is_present: false, is_supervisor: false, username: null, app_role: null, user_id: null } : s))
            );
            flash("success", "La fiche a été anonymisée.");
          } else refused(res, res.error || `Impossible d’anonymiser la fiche de ${member.full_name}.`);
        },
      });
    },
    [ask, setStaff, flash, refused]
  );

  const save = (input: NewStaffInput) =>
    runForResult(async () => {
      const member = form.member;
      if (member) {
        const res = await updateStaffMember(member.id, { ...input, phone_number: input.phone_number ?? "" }, staffSeen(member));
        if (res.success) {
          setStaff((prev) => prev.map((s) =>
              s.id === member.id
                ? { ...s, ...input, phone_number: input.phone_number ?? "" }
                : input.is_supervisor && s.department === input.department
                  ? { ...s, is_supervisor: false }
                  : s
            ));
          setFormOpen(false);
          flash("success", `La fiche de ${input.full_name} a été mise à jour.`);
        } else {
          // a stale form is closed: the list reloads with the current record
          if ("stale" in res) setFormOpen(false);
          refused(res, res.error || `Impossible de mettre à jour la fiche de ${member.full_name}.`);
        }
        return Boolean(res.success);
      }
      const res = await createStaffMember({ ...input, shift_status: "ON_SHIFT" });
      if (res.success) {
        setFormOpen(false);
        // the person's account exists already: its sign-in is shown once, to hand over
        setCredentials({ fullName: res.data.fullName, username: res.data.username, password: res.data.temporaryPassword, expiresAt: res.data.expiresAt });
      } else flash("danger", res.error || "Impossible d’ajouter l’employé.");
      return Boolean(res.success);
    });

  const formElement = (
    <>
      <StaffFormSheet
        key={`staff-${form.member?.id ?? "new"}`}
        open={form.open}
        onOpenChange={setFormOpen}
        member={form.member}
        isAdmin={isAdmin}
        staff={staff}
        takenUsernames={takenUsernames}
        pending={isPending}
        onSubmit={save}
        onAnonymize={askAnonymize}
      />
      <TemporaryPasswordSheet credentials={credentials} onClose={() => setCredentials(null)} />
    </>
  );

  return { staff, onShiftCount, toggleShift, askAbsent, askRemove, openCreate, openEdit, formElement };
}
