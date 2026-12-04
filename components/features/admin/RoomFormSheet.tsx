"use client";

import { useId, useState } from "react";
import { DoorOpen, Hash, Save } from "lucide-react";
import type { HotelRoom } from "@/utils/roomsData";
import { ResponsiveSheet, SheetActions } from "@/components/app/ResponsiveSheet";
import { Button } from "@/components/ui/button";
import { Field, Select, TextInput } from "@/components/features/Forms";
import { useBlocks } from "@/components/app/HotelLists";
import { FLOOR_MAX, FLOOR_MIN, floorLabel, floorProblem, roomNumberProblem } from "@/lib/rooms";
import { INPUT_ICON } from "@/lib/styles";

export type RoomFormInput = { room_number: string; floor: number; block: string };

/** A floor typed in a number field: the number, or null while it is empty or not a whole number. */
export const typedFloor = (text: string) => (/^-?\d+$/.test(text.trim()) ? Number(text.trim()) : null);

/** The floor field's hint: what the typed floor means, or what is wrong with it. */
export const floorHint = (floor: number | null) =>
  floor === null ? `De ${FLOOR_MIN} à ${FLOOR_MAX} : 0 pour le rez-de-chaussée, moins pour un sous-sol.` : (floorProblem(floor) ?? floorLabel(floor));

/**
 * Add or edit a room of the inventory: its number, floor and block, as the hotel names
 * them. Blocks come from « Configuration ». Render with `key={room?.id ?? "new"}`.
 */
export function RoomFormSheet({
  open,
  onOpenChange,
  room,
  pending,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  room?: HotelRoom | null;
  pending: boolean;
  onSubmit: (input: RoomFormInput) => Promise<boolean>;
}) {
  const id = useId();
  const editing = Boolean(room);
  const blocks = useBlocks();
  const blockChoices = blocks.options(room?.block);
  const [number, setNumber] = useState(room?.room_number ?? "");
  const [floorText, setFloorText] = useState(room ? String(room.floor) : "");
  const [block, setBlock] = useState(room?.block ?? blockChoices[0]?.value ?? "");
  const floor = typedFloor(floorText);
  const numberProblem = number.trim() ? roomNumberProblem(number.trim()) : null;

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title={editing ? `Modifier la chambre ${room?.room_number}` : "Ajouter une chambre"}
      description={editing ? "Changer le numéro régénère le QR code de la porte." : "La chambre est créée libre et propre."}
      footer={
        <SheetActions onCancel={() => onOpenChange(false)}>
          <Button
            type="submit"
            form={`${id}-form`}
            variant="primary"
            isLoading={pending}
            loadingText="Enregistrement"
            disabled={!blockChoices.length}
            leftIcon={editing ? <Save className="size-4" aria-hidden /> : <DoorOpen className="size-4" aria-hidden />}
            className="justify-center"
          >
            {editing ? "Enregistrer" : "Ajouter la chambre"}
          </Button>
        </SheetActions>
      }
    >
      <form
        id={`${id}-form`}
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (floor === null) return;
          await onSubmit({ room_number: number.trim(), floor, block });
        }}
      >
        <Field label="Numéro" htmlFor={`${id}-number`} hint={numberProblem ?? "Tel qu’il est sur la porte : chiffres, lettres ou tirets."}>
          <div className="relative">
            <Hash className={INPUT_ICON} aria-hidden />
            <TextInput id={`${id}-number`} required maxLength={10} autoComplete="off" placeholder="ex. 3077" value={number} onChange={(e) => setNumber(e.target.value)} aria-invalid={Boolean(numberProblem)} className="pl-9" />
          </div>
        </Field>
        <Field label="Étage" htmlFor={`${id}-floor`} hint={floorHint(floor)}>
          <TextInput id={`${id}-floor`} required type="number" inputMode="numeric" min={FLOOR_MIN} max={FLOOR_MAX} step={1} value={floorText} onChange={(e) => setFloorText(e.target.value)} />
        </Field>
        <Field label="Bloc" htmlFor={`${id}-block`} hint={blockChoices.length ? undefined : "Aucun bloc : ajoutez-en un dans Configuration › Blocs."}>
          <Select id={`${id}-block`} value={block} options={blockChoices} onChange={setBlock} placeholder="Choisir un bloc" disabled={!blockChoices.length} />
        </Field>
      </form>
    </ResponsiveSheet>
  );
}
