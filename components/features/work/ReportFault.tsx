"use client";

import { useId, useState } from "react";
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
 * « Défaut constaté »: a fault found in a room goes to the service technique as a new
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
      title={sent ? "Défaut signalé" : "Signaler un défaut"}
      description={sent ? `Chambre ${sent.roomNumber} : le service technique est prévenu.` : "Ce qui est cassé ou ne marche pas dans une chambre : le service technique le reçoit à prendre."}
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
  const { runForResult, refused, isPending } = useActions();
  const subject = useTicketSubject(FAULT_SERVICE);
  const [room, setRoom] = useState(initialRoom ?? "");
  const [priority, setPriority] = useState<Reclamation["priority"]>("STANDARD");
  const [description, setDescription] = useState("");

  const send = () =>
    runForResult(async () => {
      const choice = subject.choice();
      const res = await reportFault({ roomNumber: room, category: choice.category, otherProblem: choice.otherProblem, description, priority });
      if (!res.success) {
        refused(res, res.error || "Impossible de signaler le défaut.");
        return false;
      }
      onSent(res.data);
      return true;
    });

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={submitThenReset(send, () => {
        setDescription("");
        subject.reset();
      })}
    >
      <RoomNumberField id={id} value={room} onChange={setRoom} />
      <DepartmentIssueFields id={id} subject={subject} fixedService />
      <Segmented label="Priorité" value={priority} onChange={setPriority} options={PRIORITIES} />
      <Field label="Détails" htmlFor={`${id}-desc`}>
        <TextArea id={`${id}-desc`} placeholder="ex. le robinet de la salle de bain fuit" value={description} onChange={(e) => setDescription(e.target.value)} />
      </Field>
      <Button type="submit" variant="primary" size="lg" isLoading={isPending} loadingText="Envoi" leftIcon={<Send className="size-4" aria-hidden />} className="w-full justify-center">
        Envoyer au service technique
      </Button>
    </form>
  );
}
