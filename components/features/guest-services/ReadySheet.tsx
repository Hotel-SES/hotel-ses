"use client";

import { RotateCcw } from "lucide-react";
import { reopenGuestService } from "@/app/guest-service-actions";
import { ResponsiveSheet, SheetActions } from "@/components/app/ResponsiveSheet";
import { LevelBadge } from "@/components/features/guest-services/ServiceSummary";
import { ServicePhotos } from "@/components/features/guest-services/ServicePhotos";
import { Button } from "@/components/ui/button";
import { useActions } from "@/hooks/useActions";
import { formatDateTime } from "@/lib/datetime";
import type { GuestService } from "@/lib/guest-services";

export function ReadySheet({ service, type, mayReopen, onClose }: { service: GuestService | null; type: string; mayReopen: boolean; onClose: () => void }) {
  const { run, refused, flash, isPending } = useActions();
  const reopen = () =>
    run(async () => {
      const res = await reopenGuestService(service!.id);
      if (!res.success) refused(res, res.error || "Le service n’a pas été rouvert.");
      else flash("success", `Chambre ${service!.room.room_number} : service remis à préparer.`);
      onClose();
    });
  return (
    <ResponsiveSheet
      open={service !== null}
      onOpenChange={(o) => !o && !isPending && onClose()}
      title={service ? `Chambre ${service.room.room_number}` : ""}
      description={type}
      footer={
        <SheetActions
          onCancel={onClose}
          cancelLabel="Fermer"
          cancelDisabled={isPending}
          secondary={
            mayReopen && (
              <Button variant="ghost" className="w-full justify-center" isLoading={isPending} loadingText="Enregistrement" onClick={reopen} leftIcon={<RotateCcw className="size-4" aria-hidden />}>
                Remettre à préparer
              </Button>
            )
          }
        />
      }
    >
      {service && (
        <div className="flex flex-col gap-4">
          <ServicePhotos photos={service.photos} large />
          <dl className="flex flex-col gap-3 text-sm [&_dt]:text-fg-muted">
            <div>
              <dt>Demandé{service.created_by && ` par ${service.created_by.full_name}`}</dt>
              <dd className="whitespace-pre-line break-words">{service.note}</dd>
            </div>
            {service.done_note && (
              <div>
                <dt>Note de la gouvernante</dt>
                <dd className="whitespace-pre-line break-words">{service.done_note}</dd>
              </div>
            )}
            <div>
              <dt>Prêt{service.closed_by && ` · ${service.closed_by.full_name}`}</dt>
              <dd className="tabular-nums">
                {service.closed_at && formatDateTime(service.closed_at)} (prévu {formatDateTime(service.due_at)})
              </dd>
            </div>
          </dl>
          {service.guest_level !== "STANDARD" && (
            <div>
              <LevelBadge level={service.guest_level} />
            </div>
          )}
        </div>
      )}
    </ResponsiveSheet>
  );
}
