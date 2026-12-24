"use client";

import { useId, useState, type ReactNode } from "react";
import { CircleCheck, Send } from "lucide-react";
import { ResponsiveSheet } from "@/components/app/ResponsiveSheet";
import { Button } from "@/components/ui/button";
import { DepartmentIssueFields, Field, PRIORITIES, RoomNumberField, Segmented, submitThenReset, TextArea, useTicketSubject } from "@/components/features/Forms";
import { RequestPhotos } from "@/components/features/RequestPhotos";
import { useActions } from "@/hooks/useActions";
import { reportFault } from "@/app/actions";
import { FAULT_SERVICE } from "@/lib/workspaces";
import type { Reclamation } from "@/utils/roomsData";

/**
 * « Nouvelle intervention »: a fault found in a room goes to the service technique as a new
 * request. Once sent, the same sheet offers to add photos of it.
 */
export function ReportFaultSheet({ open, onOpenChange, room }: { open: boolean; onOpenChange: (open: boolean) => void; room?: string }) {
  const [sent, setSent] = useState<{ id: number; roomNumber: string } | null>(null);
  const close = (isOpen: boolean) => {
    if (!isOpen) setSent(null);
    onOpenChange(isOpen);
  };
  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={close}
      title={sent ? "Intervention envoyée" : "Nouvelle intervention"}
      description={sent ? `Chambre ${sent.roomNumber} : la maintenance est prévenue.` : "Ce qui est cassé ou ne marche pas dans une chambre : la maintenance s’en charge."}
    >
      {sent ? (
        <div className="flex flex-col gap-4">
          <p className="flex items-center gap-2 text-sm text-fg-secondary">
            <CircleCheck className="size-4 shrink-0 text-success" aria-hidden />
            Une photo aide le technicien à venir avec ce qu’il faut.
          </p>
          <RequestPhotos requestId={sent.id} />
          <Button variant="primary" size="lg" className="w-full justify-center" onClick={() => close(false)}>
            Terminé
          </Button>
        </div>
      ) : (
        // keyed by room: opening it from another room starts a fresh form
        <FaultForm key={room ?? ""} room={room} onSent={setSent} />
      )}
    </ResponsiveSheet>
  );
}

function FaultForm({ room: initialRoom, onSent }: { room?: string; onSent: (sent: { id: number; roomNumber: string }) => void }) {
  const id = useId();
  const [room, setRoom] = useState(initialRoom ?? "");
  return (
    <InterventionForm
      send={async (input) => {
        const res = await reportFault({ roomNumber: room, ...input });
        if (res.success) onSent(res.data);
        return res;
      }}
    >
      <RoomNumberField id={id} value={room} onChange={setRoom} />
    </InterventionForm>
  );
}

type InterventionInput = { category: string; otherProblem: string | null; description: string; priority: Reclamation["priority"] };

/** What to send to maintenance. `children`: fields above (the room, when it isn't known); `from`: what the réclamation already says. */
export function InterventionForm({
  send: submit,
  from,
  children,
}: {
  send: (input: InterventionInput) => Promise<{ success: boolean; error?: string; stale?: true }>;
  from?: Pick<Reclamation, "description" | "priority">;
  children?: ReactNode;
}) {
  const id = useId();
  const { runForResult, refused, isPending } = useActions();
  const subject = useTicketSubject(FAULT_SERVICE);
  const [priority, setPriority] = useState<Reclamation["priority"]>(from?.priority ?? "STANDARD");
  const [description, setDescription] = useState(from?.description ?? "");

  const send = () =>
    runForResult(async () => {
      const { category, otherProblem } = subject.choice();
      const res = await submit({ category, otherProblem, description: description.trim(), priority });
      if (!res.success) refused(res, res.error || "Impossible d’envoyer l’intervention.");
      return res.success;
    });

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={submitThenReset(send, () => {
        setDescription("");
        subject.reset();
      })}
    >
      {children}
      <DepartmentIssueFields id={id} subject={subject} fixedService />
      <Segmented label="Priorité" value={priority} onChange={setPriority} options={PRIORITIES} />
      <Field label="Détails" htmlFor={`${id}-desc`}>
        <TextArea id={`${id}-desc`} placeholder="ex. le robinet de la salle de bain fuit" value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <Button type="submit" variant="primary" size="lg" isLoading={isPending} loadingText="Envoi" leftIcon={<Send className="size-4" aria-hidden />} className="w-full justify-center">
        Envoyer à la maintenance
      </Button>
    </form>
  );
}
