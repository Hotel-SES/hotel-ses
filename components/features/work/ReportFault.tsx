"use client";

import { useId, useState, type ReactNode } from "react";
import { CircleCheck, Send } from "lucide-react";
import { ResponsiveSheet } from "@/components/app/ResponsiveSheet";
import { Button } from "@/components/ui/button";
import { MoreFields, ProblemTiles, RoomNumberField, submitThenReset, useTicketSubject } from "@/components/features/Forms";
import { PhotoPicker, RequestPhotos } from "@/components/features/RequestPhotos";
import { useRights } from "@/components/app/RightsProvider";
import { Switch } from "@/components/ui/switch";
import { useFlash } from "@/components/app/notice";
import { sendPhotos } from "@/lib/send-photos";
import { can } from "@/lib/permissions";
import { useActions } from "@/hooks/useActions";
import { reportFault } from "@/app/actions";
import { FAULT_SERVICE } from "@/lib/workspaces";
import type { Reclamation } from "@/utils/roomsData";

export function ReportFaultSheet({ open, onOpenChange, room }: { open: boolean; onOpenChange: (open: boolean) => void; room?: string }) {
  const [sent, setSent] = useState<{ id: number; roomNumber: string; outOfService: boolean } | null>(null);
  const close = (isOpen: boolean) => {
    if (!isOpen) setSent(null);
    onOpenChange(isOpen);
  };
  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={close}
      title={sent ? "Intervention envoyée" : "Nouvelle intervention"}
      description={sent ? `Chambre ${sent.roomNumber}${sent.outOfService ? " hors service : la maintenance et la réception sont prévenues." : " : la maintenance est prévenue."}` : "Ce qui est cassé ou ne marche pas dans une chambre : la maintenance s’en charge."}
    >
      {sent ? (
        <div className="flex flex-col gap-4">
          <p className="flex items-center gap-2 text-sm text-fg-secondary">
            <CircleCheck className="size-4 shrink-0 text-success" aria-hidden />
            Une photo aide le technicien à venir avec ce qu’il faut.
          </p>
          <RequestPhotos requestId={sent.id} kinds={["problem"]} />
          <Button variant="primary" size="lg" className="w-full justify-center" onClick={() => close(false)}>
            Terminé
          </Button>
        </div>
      ) : (
        <FaultForm key={room ?? ""} room={room} onSent={setSent} />
      )}
    </ResponsiveSheet>
  );
}

function FaultForm({ room: initialRoom, onSent }: { room?: string; onSent: (sent: { id: number; roomNumber: string; outOfService: boolean }) => void }) {
  const id = useId();
  const [room, setRoom] = useState(initialRoom ?? "");
  const flash = useFlash();
  const mayTakeOut = can(useRights(), "rooms.service");
  return (
    <InterventionForm
      outOfService={mayTakeOut ? "ask" : undefined}
      send={async (input, photos) => {
        const res = await reportFault({ roomNumber: room, ...input });
        if (res.success) {
          const unsent = await sendPhotos(res.data.id, "problem", photos);
          if (unsent) flash("danger", unsent);
          onSent(res.data);
        }
        return res;
      }}
    >
      <RoomNumberField id={id} value={room} onChange={setRoom} />
    </InterventionForm>
  );
}

type InterventionInput = { category: string; otherProblem: string | null; description: string; priority: Reclamation["priority"]; outOfService: boolean };

export function InterventionForm({
  send: submit,
  from,
  outOfService,
  children,
}: {
  send: (input: InterventionInput, photos: File[]) => Promise<{ success: boolean; error?: string; stale?: true }>;
  from?: Pick<Reclamation, "description" | "priority">;
  outOfService?: "ask" | "always";
  children?: ReactNode;
}) {
  const id = useId();
  const [takeOut, setTakeOut] = useState(outOfService === "always");
  const { runForResult, refused, isPending } = useActions();
  const subject = useTicketSubject(FAULT_SERVICE, undefined, { blank: true });
  const [missing, setMissing] = useState(false);
  const [priority, setPriority] = useState<Reclamation["priority"]>(from?.priority ?? "STANDARD");
  const [description, setDescription] = useState(from?.description ?? "");
  const [photos, setPhotos] = useState<File[]>([]);

  const send = () => {
    setMissing(!subject.category);
    if (!subject.category) return false;
    return runForResult(async () => {
      const { category, otherProblem } = subject.choice();
      const res = await submit({ category, otherProblem, description: description.trim(), priority, outOfService: takeOut }, photos);
      if (!res.success) refused(res, res.error || "Impossible d’envoyer l’intervention.");
      return res.success;
    });
  };

  return (
    <form
      className="flex flex-col gap-4"
      onSubmit={submitThenReset(send, () => {
        setDescription("");
        setPhotos([]);
        subject.reset();
      })}
    >
      {children}
      <ProblemTiles id={id} subject={subject} missing={missing} />
      {outOfService === "ask" && (
        <div className="flex items-center gap-3 rounded-xl border border-border px-3.5 py-2">
          <span id={`${id}-out`} className="min-w-0 flex-1">
            <span className="block text-sm font-medium">Mettre la chambre hors service</span>
            <span className="block text-sm text-fg-muted">Aucun client jusqu’à sa remise en service.</span>
          </span>
          <Switch checked={takeOut} onCheckedChange={setTakeOut} aria-labelledby={`${id}-out`} />
        </div>
      )}
      <PhotoPicker files={photos} onChange={setPhotos} />
      <MoreFields id={id} priority={priority} setPriority={setPriority} description={description} setDescription={setDescription} placeholder="ex. le robinet de la salle de bain fuit" />
      <Button type="submit" variant="primary" size="lg" isLoading={isPending} loadingText="Envoi" leftIcon={<Send className="size-4" aria-hidden />} className="w-full justify-center">
        {outOfService === "always" ? "Mettre hors service" : "Envoyer à la maintenance"}
      </Button>
    </form>
  );
}
