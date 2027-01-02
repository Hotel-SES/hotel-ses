"use client";

import { useId, useState, type ReactNode } from "react";
import { ResponsiveSheet, SheetActions } from "@/components/app/ResponsiveSheet";
import { Field, TextInput } from "@/components/features/Forms";
import { Button } from "@/components/ui/button";
import { findRoom, lendRefusal, splitRooms, timeProblem, timesProblem, type DayUse, type LateRoom, type ShowerTurn } from "@/lib/floor-report";
import { isOutOfService } from "@/lib/rooms";
import type { HotelRoom } from "@/utils/roomsData";

type SheetProps = { rooms: readonly HotelRoom[]; onClose: () => void };

const MISSING = "Cette chambre n’existe pas.";

function RowSheet({ title, description, problem, onAdd, onClose, children }: { title: string; description?: string; problem: string | null; onAdd: () => void; onClose: () => void; children: ReactNode }) {
  const [tried, setTried] = useState(false);
  const id = useId();
  return (
    <ResponsiveSheet
      open
      onOpenChange={(o) => !o && onClose()}
      title={title}
      description={description}
      footer={
        <SheetActions onCancel={onClose}>
          <Button type="submit" form={`${id}-form`} className="justify-center">
            Ajouter
          </Button>
        </SheetActions>
      }
    >
      <form
        id={`${id}-form`}
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          setTried(true);
          if (!problem) onAdd();
        }}
      >
        {children}
        {tried && problem && (
          <p role="alert" className="text-sm text-danger">
            {problem}
          </p>
        )}
      </form>
    </ResponsiveSheet>
  );
}

function RoomField({ label, value, onChange, note }: { label: string; value: string; onChange: (value: string) => void; note?: string | null }) {
  const id = useId();
  return (
    <Field label={label} htmlFor={id}>
      <TextInput id={id} inputMode="numeric" autoComplete="off" placeholder="Numéro" value={value} onChange={(e) => onChange(e.target.value)} />
      {note && (
        <p aria-live="polite" className="text-sm text-fg-muted">
          {note}
        </p>
      )}
    </Field>
  );
}

function TimeField({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <Field label={label} htmlFor={id}>
      <TextInput id={id} type="time" step={300} value={value} onChange={(e) => onChange(e.target.value)} />
    </Field>
  );
}

function FromTo({ from, to, setFrom, setTo }: { from: string; to: string; setFrom: (v: string) => void; setTo: (v: string) => void }) {
  return (
    <div className="grid grid-cols-2 gap-3">
      <TimeField label="De" value={from} onChange={setFrom} />
      <TimeField label="À" value={to} onChange={setTo} />
    </div>
  );
}

const stateOf = (room?: HotelRoom) => (!room ? null : isOutOfService(room) ? "Hors service" : room.is_occupied ? "Occupée" : "Libre");

export function LateSheet({ rooms, taken, onAdd, onClose }: SheetProps & { taken: readonly string[]; onAdd: (row: LateRoom) => void }) {
  const [number, setNumber] = useState("");
  const [until, setUntil] = useState("");
  const room = findRoom(rooms, number);
  const problem = !room ? MISSING : taken.includes(room.room_number) ? `La ${room.room_number} est déjà dans la liste.` : timeProblem(until);
  return (
    <RowSheet title="Chambre tardive" description="Le client garde sa chambre plus longtemps." problem={problem} onAdd={() => onAdd({ room: room!.room_number, until })} onClose={onClose}>
      <RoomField label="Chambre" value={number} onChange={setNumber} note={stateOf(room)} />
      <TimeField label="Jusqu’à" value={until} onChange={setUntil} />
    </RowSheet>
  );
}

export function DayUseSheet({ rooms, onAdd, onClose }: SheetProps & { onAdd: (row: DayUse) => void }) {
  const [number, setNumber] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const room = findRoom(rooms, number);
  return (
    <RowSheet title="Day use" description="Une chambre louée pour la journée." problem={!room ? MISSING : timesProblem(from, to)} onAdd={() => onAdd({ room: room!.room_number, from, to })} onClose={onClose}>
      <RoomField label="Chambre" value={number} onChange={setNumber} note={stateOf(room)} />
      <FromTo from={from} to={to} setFrom={setFrom} setTo={setTo} />
    </RowSheet>
  );
}

export function ShowerSheet({ rooms, onAdd, onClose }: SheetProps & { onAdd: (row: ShowerTurn) => void }) {
  const [guest, setGuest] = useState("");
  const [shower, setShower] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const guestRoom = findRoom(rooms, guest);
  const showerRoom = findRoom(rooms, shower);
  const problem = !guestRoom ? "La chambre du client n’existe pas." : guestRoom === showerRoom ? "Choisissez une autre chambre que celle du client." : (lendRefusal(showerRoom) ?? timesProblem(from, to));
  return (
    <RowSheet title="Chambre douche" description="Le client a rendu sa chambre, on lui prête une douche." problem={problem} onAdd={() => onAdd({ guest: guestRoom!.room_number, shower: showerRoom!.room_number, from, to })} onClose={onClose}>
      <div className="grid grid-cols-2 gap-3">
        <RoomField label="Chambre du client" value={guest} onChange={setGuest} />
        <RoomField label="Chambre douche" value={shower} onChange={setShower} note={stateOf(showerRoom)} />
      </div>
      <FromTo from={from} to={to} setFrom={setFrom} setTo={setTo} />
      <p className="text-sm text-fg-muted">À la fin de l’heure, la chambre douche passe « À nettoyer ».</p>
    </RowSheet>
  );
}

export function RoomsSheet({ title, rooms, onAdd, onClose }: SheetProps & { title: string; onAdd: (numbers: string[]) => void }) {
  const [text, setText] = useState("");
  const { known, unknown } = splitRooms(text, rooms);
  const problem = unknown.length ? `${unknown.length > 1 ? "Chambres inconnues" : "Chambre inconnue"} : ${unknown.join(", ")}.` : known.length ? null : "Indiquez une chambre.";
  const id = useId();
  return (
    <RowSheet title={title} problem={problem} onAdd={() => onAdd(known)} onClose={onClose}>
      <Field label="Chambres" htmlFor={id} hint="Plusieurs numéros à la fois : séparez-les par un espace.">
        <TextInput id={id} autoComplete="off" placeholder="ex. 1018 2045" value={text} onChange={(e) => setText(e.target.value)} />
      </Field>
    </RowSheet>
  );
}
