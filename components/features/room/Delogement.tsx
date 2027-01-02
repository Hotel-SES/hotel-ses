"use client";

import { createContext, useCallback, useContext, useId, useMemo, useState, type ReactNode } from "react";
import { CircleCheck, Wrench } from "lucide-react";
import { moveGuests } from "@/app/move-actions";
import { useQuickDispatch } from "@/components/app/QuickDispatch";
import { ResponsiveSheet, SheetActions } from "@/components/app/ResponsiveSheet";
import { Field, Segmented, TextArea, TextInput } from "@/components/features/Forms";
import { Button } from "@/components/ui/button";
import { useActions } from "@/hooks/useActions";
import { plural } from "@/lib/format";
import { CAUSE_MAX, causeProblem } from "@/lib/room-moves";
import { CLEANING_LABEL, floorLabel, isOutOfService } from "@/lib/rooms";
import { cn } from "@/lib/utils";
import type { HotelRoom } from "@/utils/roomsData";

type Used = "yes" | "no";
type OpenMove = (roomNumber?: string) => void;

const USED = [
  { value: "yes", label: "Utilisée" },
  { value: "no", label: "Non utilisée" },
] as const;

const DelogementContext = createContext<OpenMove | null>(null);

export const useDelogement = () => useContext(DelogementContext);

export function DelogementProvider({ rooms, children }: { rooms: HotelRoom[]; children: ReactNode }) {
  const [opened, setOpened] = useState<{ room?: string; key: number } | null>(null);
  const [shown, setShown] = useState(false);
  const openMove = useCallback<OpenMove>((room) => {
    setOpened((prev) => ({ room, key: (prev?.key ?? 0) + 1 }));
    setShown(true);
  }, []);
  return (
    <DelogementContext.Provider value={openMove}>
      {children}
      {opened && <DelogementSheet key={opened.key} open={shown} room={opened.room} rooms={rooms} onClose={() => setShown(false)} />}
    </DelogementContext.Provider>
  );
}

const findRoom = (rooms: readonly HotelRoom[], number: string) => rooms.find((r) => r.room_number.toLowerCase() === number.trim().toLowerCase());
const headcount = (room: HotelRoom) => `${plural(room.adult_count ?? 0, "adulte")}, ${plural(room.child_count ?? 0, "enfant")}`;

function DelogementSheet({ open, room: given, rooms, onClose }: { open: boolean; room?: string; rooms: HotelRoom[]; onClose: () => void }) {
  const id = useId();
  const quick = useQuickDispatch();
  const { run, refused, flash, isPending } = useActions();
  const [fromNumber, setFromNumber] = useState(given ?? "");
  const [toNumber, setToNumber] = useState("");
  const [cause, setCause] = useState("");
  const [used, setUsed] = useState<Used | null>(null);
  const [left, setLeft] = useState<{ from: string; to: string } | null>(null);

  const from = findRoom(rooms, fromNumber);
  const to = findRoom(rooms, toNumber);
  const ready = rooms.filter((r) => !r.is_occupied && !isOutOfService(r) && r.cleaning_status === "CLEAN");
  const toTaken = to !== undefined && (to.is_occupied || isOutOfService(to));
  const complete = from?.is_occupied && to && !toTaken && !causeProblem(cause) && used !== null;

  const fromNote = !fromNumber.trim() ? "La chambre que le client quitte" : !from ? "Cette chambre n’existe pas" : from.is_occupied ? headcount(from) : "Libre : aucun client à déloger";
  const toNote = !toNumber.trim()
    ? `${ready.length} libres et propres`
    : !to
      ? "Cette chambre n’existe pas"
      : isOutOfService(to)
        ? "Hors service"
        : to.is_occupied
          ? "Occupée"
          : `Libre · ${CLEANING_LABEL[to.cleaning_status]} · ${floorLabel(to.floor)}`;
  const unusedState = !from || from.cleaning_status === "CLEAN" ? "elle reste propre et libre" : `elle garde son état, « ${CLEANING_LABEL[from.cleaning_status]} »`;

  const move = () => {
    if (!complete) return;
    run(async () => {
      const res = await moveGuests({ from: from.id, to: to.id, cause, used: used === "yes" });
      if (!res.success) return refused(res, res.error || "Impossible d’enregistrer le délogement.");
      if (used === "no" && quick) return setLeft({ from: from.room_number, to: to.room_number });
      flash("success", `Chambre ${from.room_number} délogée vers la ${to.room_number}.${used === "yes" ? " La gouvernante est prévenue." : ""}`);
      onClose();
    });
  };

  if (left)
    return (
      <ResponsiveSheet
        open={open}
        onOpenChange={(o) => !o && onClose()}
        title={`Client délogé vers la ${left.to}`}
        description={`La chambre ${left.from} peut recevoir un autre client.`}
        footer={
          <SheetActions onCancel={onClose} cancelLabel="Terminé">
            <Button
              className="justify-center"
              leftIcon={<Wrench className="size-4" aria-hidden />}
              onClick={() => {
                onClose();
                quick?.openDispatch("intervention", left.from);
              }}
            >
              Signaler un problème
            </Button>
          </SheetActions>
        }
      >
        <p className="flex items-start gap-2 text-sm text-fg-secondary">
          <CircleCheck className="mt-0.5 size-4 shrink-0 text-success" aria-hidden />
          {`Quelque chose ne marche pas dans la ${left.from} ? Signalez-le à la maintenance avant de la redonner.`}
        </p>
      </ResponsiveSheet>
    );

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={(o) => !o && !isPending && onClose()}
      title={given ? `Déloger la chambre ${given}` : "Délogement"}
      description={given && from ? headcount(from) : "Changer un client de chambre"}
      footer={
        <SheetActions onCancel={onClose} cancelDisabled={isPending}>
          <Button onClick={move} disabled={!complete} isLoading={isPending} loadingText="Enregistrement" className="justify-center">
            {to && !toTaken ? `Déloger vers la ${to.room_number}` : "Déloger"}
          </Button>
        </SheetActions>
      }
    >
      <div className="flex flex-col gap-5">
        {!given && <RoomField id={`${id}-from`} label="Chambre actuelle" value={fromNumber} onChange={setFromNumber} note={fromNote} tone={fromNumber.trim() && !from?.is_occupied ? "danger" : "muted"} />}
        <RoomField id={`${id}-to`} label="Nouvelle chambre" value={toNumber} onChange={setToNumber} note={toNote} tone={toNumber.trim() && (!to || toTaken) ? "danger" : to && to.cleaning_status !== "CLEAN" ? "warning" : "muted"} offered={ready} />
        <Field label="Cause du délogement" htmlFor={`${id}-cause`} hint="Obligatoire. La gouvernante la voit.">
          <TextArea id={`${id}-cause`} required maxLength={CAUSE_MAX} placeholder="ex. la climatisation ne refroidit plus" value={cause} onChange={(e) => setCause(e.target.value)} />
        </Field>
        <div className="flex flex-col gap-1.5">
          <Segmented label={from ? `La chambre ${from.room_number} a été` : "La chambre quittée a été"} value={used ?? ("" as Used)} onChange={setUsed} options={USED} />
          <p className="text-sm text-fg-muted">
            Utilisée : la gouvernante la nettoie.
            <br />
            {`Non utilisée : ${unusedState}.`}
          </p>
        </div>
      </div>
    </ResponsiveSheet>
  );
}

const NOTE_TONE = { muted: "text-fg-muted", warning: "text-warning", danger: "text-danger" } as const;

function RoomField({ id, label, value, onChange, note, tone, offered }: { id: string; label: string; value: string; onChange: (value: string) => void; note: string; tone: keyof typeof NOTE_TONE; offered?: readonly HotelRoom[] }) {
  return (
    <Field label={label} htmlFor={id}>
      <TextInput id={id} list={offered && `${id}-rooms`} inputMode="numeric" autoComplete="off" placeholder="Numéro" value={value} onChange={(e) => onChange(e.target.value)} aria-describedby={`${id}-note`} />
      {offered && (
        <datalist id={`${id}-rooms`}>
          {offered.map((r) => (
            <option key={r.id} value={r.room_number} />
          ))}
        </datalist>
      )}
      <p id={`${id}-note`} aria-live="polite" className={cn("text-sm", NOTE_TONE[tone])}>
        {note}
      </p>
    </Field>
  );
}
