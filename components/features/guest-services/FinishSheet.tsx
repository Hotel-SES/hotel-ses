"use client";

import { useId, useState } from "react";
import { Send } from "lucide-react";
import { finishGuestService, removeServicePhoto } from "@/app/guest-service-actions";
import { ResponsiveSheet, SheetActions } from "@/components/app/ResponsiveSheet";
import { Field, TextArea } from "@/components/features/Forms";
import { ServicePhotos } from "@/components/features/guest-services/ServicePhotos";
import { PhotoPicker } from "@/components/features/RequestPhotos";
import { Button } from "@/components/ui/button";
import { useActions } from "@/hooks/useActions";
import { SERVICE_NOTE_MAX, type GuestService } from "@/lib/guest-services";
import { sendServicePhoto } from "@/lib/send-photos";
import { dueText } from "./ServiceSummary";

export function FinishSheet({ service, type, now, onClose }: { service: GuestService | null; type: string; now: number; onClose: () => void }) {
  const id = useId();
  const { run, refused, flash, isPending } = useActions();
  const [files, setFiles] = useState<File[]>([]);
  const [note, setNote] = useState("");
  const already = service?.photos.length ?? 0;

  const send = () => {
    if (!service) return;
    run(async () => {
      const problems = await Promise.all(files.map((file) => sendServicePhoto(service.id, file)));
      const unsent = files.filter((_, i) => problems[i] !== null);
      if (unsent.length) {
        setFiles(unsent);
        return flash("danger", problems.find((p) => p !== null)!);
      }
      setFiles([]);
      const res = await finishGuestService(service.id, note);
      if (!res.success) return refused(res, res.error || "Le service n’a pas été enregistré.");
      flash("success", `Chambre ${service.room.room_number} : la réception et la direction ont la photo.`);
      onClose();
    });
  };
  const remove = (photoId: number) =>
    run(async () => {
      const res = await removeServicePhoto(photoId);
      if (!res.success) refused(res, res.error || "Impossible de retirer la photo.");
    });

  return (
    <ResponsiveSheet
      open={service !== null}
      onOpenChange={(o) => !o && !isPending && onClose()}
      title={service ? `C’est prêt, chambre ${service.room.room_number}` : ""}
      description={service ? `${type} · ${dueText(service.due_at, now)}` : undefined}
      footer={
        <SheetActions onCancel={onClose} cancelDisabled={isPending}>
          <Button variant="success" onClick={send} disabled={!files.length && !already} isLoading={isPending} loadingText="Envoi" className="justify-center" leftIcon={<Send className="size-4" aria-hidden />}>
            Envoyer la photo
          </Button>
        </SheetActions>
      }
    >
      {service && (
        <div className="flex flex-col gap-5">
          <p className="whitespace-pre-line break-words rounded-lg bg-surface-hover px-3 py-2.5 text-sm">{service.note}</p>
          {already > 0 && <ServicePhotos photos={service.photos} onRemove={isPending ? undefined : remove} />}
          <PhotoPicker title="Photo du résultat" required={already === 0} already={already} files={files} onChange={setFiles} />
          <Field label="Note pour la réception (facultatif)" htmlFor={`${id}-note`}>
            <TextArea id={`${id}-note`} rows={2} className="min-h-16" maxLength={SERVICE_NOTE_MAX} placeholder="ex. le gâteau est au frais, à monter à 20 h" value={note} onChange={(e) => setNote(e.target.value)} />
          </Field>
        </div>
      )}
    </ResponsiveSheet>
  );
}
