"use client";

import { useId, useState } from "react";
import { returnLostItem } from "@/app/lost-item-actions";
import { ResponsiveSheet, SheetActions } from "@/components/app/ResponsiveSheet";
import { Field, TextInput } from "@/components/features/Forms";
import { Button } from "@/components/ui/button";
import { useActions } from "@/hooks/useActions";
import { LOST_OBJECT_MAX, checkReturnedTo, type LostItem } from "@/lib/lost-items";
import { LostItemSummary } from "./LostItemSummary";

export function ReturnSheet({ item, onClose }: { item: LostItem; onClose: () => void }) {
  const id = useId();
  const { run, refused, flash, isPending } = useActions();
  const [name, setName] = useState("");
  const ready = "name" in checkReturnedTo(name);
  const give = () =>
    run(async () => {
      const res = await returnLostItem(item.id, name);
      if (!res.success) refused(res, res.error || "La remise n’a pas été enregistrée.");
      else flash("success", `${item.object} : remise enregistrée.`);
      onClose();
    });
  return (
    <ResponsiveSheet
      open
      onOpenChange={(o) => !o && !isPending && onClose()}
      title="Rendre au client"
      footer={
        <SheetActions onCancel={onClose} cancelDisabled={isPending}>
          <Button type="submit" form={`${id}-form`} disabled={!ready} isLoading={isPending} loadingText="Enregistrement" className="justify-center">
            Objet rendu
          </Button>
        </SheetActions>
      }
    >
      <form
        id={`${id}-form`}
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          if (ready) give();
        }}
      >
        <LostItemSummary item={item} />
        <Field label="Remis à" htmlFor={`${id}-name`} hint="Le nom de la personne qui repart avec l’objet.">
          <TextInput id={`${id}-name`} autoComplete="off" maxLength={LOST_OBJECT_MAX} placeholder="ex. Mme Dupont, chambre 2031" value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
      </form>
    </ResponsiveSheet>
  );
}
