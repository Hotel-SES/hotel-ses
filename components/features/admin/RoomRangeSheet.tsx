"use client";

import { useId, useState } from "react";
import { ListPlus } from "lucide-react";
import { ResponsiveSheet, SheetActions } from "@/components/app/ResponsiveSheet";
import { Button } from "@/components/ui/button";
import { Field, Segmented, Select, TextInput } from "@/components/features/Forms";
import { useBlocks } from "@/components/app/HotelLists";
import { FLOOR_MAX, FLOOR_MIN, floorProblem, rangeNumbers, type RoomRange } from "@/lib/rooms";
import { plural } from "@/lib/format";
import { floorHint, typedFloor } from "./RoomFormSheet";

export type RoomRangeInput = RoomRange & { floor: number; block: string };

const STEPS = [
  { value: "1", label: "Tous les numéros" },
  { value: "2", label: "Un sur deux" },
] as const;

const whole = (text: string) => (/^\d+$/.test(text.trim()) ? Number(text.trim()) : NaN);

/**
 * Adds a run of rooms on one floor and in one block (« Ajouter une série »): from a
 * first to a last number, every number or every other one (one side of a corridor),
 * leaving out numbers with a given ending (13, say). Numbers already in use are skipped.
 */
export function RoomRangeSheet({
  open,
  onOpenChange,
  pending,
  onSubmit,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  pending: boolean;
  onSubmit: (input: RoomRangeInput) => Promise<boolean>;
}) {
  const id = useId();
  const blockChoices = useBlocks().options();
  const [floorText, setFloorText] = useState("");
  const [block, setBlock] = useState(blockChoices[0]?.value ?? "");
  const [fromText, setFromText] = useState("");
  const [toText, setToText] = useState("");
  const [step, setStep] = useState<"1" | "2">("1");
  const [skipEnding, setSkipEnding] = useState("");

  const floor = typedFloor(floorText);
  const range: RoomRange = { from: whole(fromText), to: whole(toText), step: step === "2" ? 2 : 1, skipEnding };
  const run = fromText && toText ? rangeNumbers(range) : null;
  const preview = !run
    ? "Indiquez le premier et le dernier numéro."
    : "problem" in run
      ? run.problem
      : `${plural(run.numbers.length, "chambre")} : ${run.numbers.slice(0, 4).join(", ")}${run.numbers.length > 4 ? ` … ${run.numbers.at(-1)}` : ""}. Les numéros déjà pris sont laissés tels quels.`;
  const ready = floor !== null && !floorProblem(floor) && Boolean(block) && run !== null && !("problem" in run);

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={onOpenChange}
      title="Ajouter une série de chambres"
      description="Les chambres sont créées libres et propres, sur un même étage et dans un même bloc."
      footer={
        <SheetActions onCancel={() => onOpenChange(false)}>
          <Button
            type="submit"
            form={`${id}-form`}
            variant="primary"
            isLoading={pending}
            loadingText="Création"
            disabled={!ready}
            leftIcon={<ListPlus className="size-4" aria-hidden />}
            className="justify-center"
          >
            {run && !("problem" in run) ? `Ajouter ${plural(run.numbers.length, "chambre")}` : "Ajouter"}
          </Button>
        </SheetActions>
      }
    >
      <form
        id={`${id}-form`}
        className="flex flex-col gap-4"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!ready || floor === null) return;
          await onSubmit({ ...range, floor, block });
        }}
      >
        <div className="grid grid-cols-2 gap-3">
          <Field label="Étage" htmlFor={`${id}-floor`} hint={floorHint(floor)}>
            <TextInput id={`${id}-floor`} required type="number" inputMode="numeric" min={FLOOR_MIN} max={FLOOR_MAX} step={1} value={floorText} onChange={(e) => setFloorText(e.target.value)} />
          </Field>
          <Field label="Bloc" htmlFor={`${id}-block`} hint={blockChoices.length ? undefined : "Aucun bloc : ajoutez-en un dans Configuration › Blocs."}>
            <Select id={`${id}-block`} value={block} options={blockChoices} onChange={setBlock} placeholder="Choisir un bloc" disabled={!blockChoices.length} />
          </Field>
          <Field label="Premier numéro" htmlFor={`${id}-from`}>
            <TextInput id={`${id}-from`} required inputMode="numeric" maxLength={10} autoComplete="off" placeholder="ex. 3001" value={fromText} onChange={(e) => setFromText(e.target.value.replace(/[^0-9]/g, ""))} />
          </Field>
          <Field label="Dernier numéro" htmlFor={`${id}-to`}>
            <TextInput id={`${id}-to`} required inputMode="numeric" maxLength={10} autoComplete="off" placeholder="ex. 3099" value={toText} onChange={(e) => setToText(e.target.value.replace(/[^0-9]/g, ""))} />
          </Field>
        </div>
        <Segmented label="Numéros" value={step} onChange={setStep} options={STEPS} />
        <Field label="Exclure les numéros finissant par" htmlFor={`${id}-skip`} hint="Facultatif, ex. 13.">
          <TextInput id={`${id}-skip`} inputMode="numeric" maxLength={3} autoComplete="off" value={skipEnding} onChange={(e) => setSkipEnding(e.target.value.replace(/[^0-9]/g, ""))} />
        </Field>
        <p className="text-sm text-fg-secondary" role="status">
          {preview}
        </p>
      </form>
    </ResponsiveSheet>
  );
}
