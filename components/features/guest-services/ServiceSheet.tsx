"use client";

import { useId, useState } from "react";
import { addGuestService, cancelGuestService, editGuestService } from "@/app/guest-service-actions";
import { ResponsiveSheet, SheetActions } from "@/components/app/ResponsiveSheet";
import { DateTimeField } from "@/components/features/DateTimeField";
import { Field, Segmented, Select, TextArea, TextInput } from "@/components/features/Forms";
import { Button } from "@/components/ui/button";
import { useActions } from "@/hooks/useActions";
import { toHotelDateTimeValue } from "@/lib/datetime";
import { GUEST_LEVELS, SERVICE_NOTE_MAX, checkService, rowOf, type GuestLevel, type GuestService } from "@/lib/guest-services";
import type { ItemCatalog } from "@/lib/lists";
import { isOutOfService } from "@/lib/rooms";
import type { HotelRoom } from "@/utils/roomsData";

const LEVELS = (Object.keys(GUEST_LEVELS) as GuestLevel[]).map((value) => ({ value, label: GUEST_LEVELS[value].label }));

export function ServiceSheet({ service, rooms, catalog, now }: { service?: GuestService; rooms: HotelRoom[]; catalog: ItemCatalog; now: number }) {
  const id = useId();
  const { run, refused, flash, isPending } = useActions();
  const [open, setOpen] = useState(true);
  const [seen] = useState(() => service && rowOf(service));
  const [roomNumber, setRoomNumber] = useState(service?.room.room_number ?? "");
  const [type, setType] = useState(service?.type ?? "");
  const [level, setLevel] = useState<GuestLevel>(service?.guest_level ?? "STANDARD");
  const [due, setDue] = useState(service ? toHotelDateTimeValue(service.due_at) : "");
  const [note, setNote] = useState(service?.note ?? "");
  const [tried, setTried] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  const room = rooms.find((r) => r.room_number.toLowerCase() === roomNumber.trim().toLowerCase());
  const draft = { roomId: room?.id ?? 0, type, level, note, due };
  const checked = checkService(draft, now, seen);
  const problem = "problem" in checked ? checked.problem : null;
  const roomNote = !roomNumber.trim() ? null : !room ? "Cette chambre n’existe pas" : isOutOfService(room) ? "Hors service" : room.is_occupied ? "Occupée" : "Libre : pour un client qui arrive";

  const save = () => {
    setTried(true);
    if (problem) return;
    run(async () => {
      const res = service && seen ? await editGuestService(service.id, draft, seen) : await addGuestService(draft);
      if (!res.success) {
        refused(res, res.error || "Le service n’a pas été enregistré.");
        if ("stale" in res) setOpen(false);
        return;
      }
      flash("success", service ? `Chambre ${room!.room_number} : service modifié. La gouvernante est prévenue.` : `Chambre ${room!.room_number} : service envoyé à la gouvernante.`);
      setOpen(false);
    });
  };
  const cancel = () =>
    run(async () => {
      const res = await cancelGuestService(service!.id);
      if (!res.success) refused(res, res.error || "Le service n’a pas été annulé.");
      else flash("success", `Chambre ${service!.room.room_number} : service annulé. La gouvernante est prévenue.`);
      setOpen(false);
    });

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={(o) => !o && !isPending && setOpen(false)}
      title={service ? `Modifier, chambre ${service.room.room_number}` : "Nouveau service client"}
      description={service ? undefined : "La gouvernante le prépare et répond avec une photo."}
      footer={
        <SheetActions
          onCancel={() => setOpen(false)}
          cancelDisabled={isPending}
          cancelLabel="Fermer"
          secondary={
            service && (
              <Button variant={cancelling ? "destructive" : "ghost"} className="w-full justify-center" disabled={isPending} onClick={() => (cancelling ? cancel() : setCancelling(true))} onBlur={() => setCancelling(false)}>
                {cancelling ? "Confirmer l’annulation" : "Annuler le service"}
              </Button>
            )
          }
        >
          <Button onClick={save} isLoading={isPending} loadingText="Envoi" className="justify-center">
            {service ? "Enregistrer" : "Envoyer à la gouvernante"}
          </Button>
        </SheetActions>
      }
    >
      <div className="flex flex-col gap-5">
        <Field label="Chambre" htmlFor={`${id}-room`}>
          <TextInput id={`${id}-room`} inputMode="numeric" autoComplete="off" placeholder="Numéro" value={roomNumber} onChange={(e) => setRoomNumber(e.target.value)} aria-describedby={`${id}-room-note`} />
          <p id={`${id}-room-note`} aria-live="polite" className={room ? "text-sm text-fg-muted" : "text-sm text-danger"}>
            {roomNote}
          </p>
        </Field>
        <Field label="Service demandé" htmlFor={`${id}-type`}>
          <Select id={`${id}-type`} value={type} placeholder="Choisir" options={catalog.options(service?.type)} onChange={setType} />
        </Field>
        <Segmented label="Client" value={level} onChange={setLevel} options={LEVELS} />
        <DateTimeField id={`${id}-due`} label="Prêt pour" value={due} onChange={setDue} required />
        <Field label="Ce que le client souhaite" htmlFor={`${id}-note`}>
          <TextArea id={`${id}-note`} required maxLength={SERVICE_NOTE_MAX} placeholder="ex. roses rouges sur le lit, carte « Joyeux anniversaire Leïla »" value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>
        {tried && problem && (
          <p role="alert" className="text-sm text-danger">
            {problem}
          </p>
        )}
      </div>
    </ResponsiveSheet>
  );
}
