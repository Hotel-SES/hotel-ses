"use client";

import { useState } from "react";
import { addGuest } from "@/app/arrival-actions";
import { ResponsiveSheet, SheetActions } from "@/components/app/ResponsiveSheet";
import { Button } from "@/components/ui/button";
import { useActions } from "@/hooks/useActions";
import { EMPTY_GUEST, checkGuest, type GuestDraft, type GuestProblems } from "@/lib/checkin";
import { GuestFields } from "./GuestFields";

export function NewGuestSheet({ open, today, onClose }: { open: boolean; today: string; onClose: () => void }) {
  const { run, refused, flash, isPending } = useActions();
  const [draft, setDraft] = useState<GuestDraft>(EMPTY_GUEST);
  const [problems, setProblems] = useState<GuestProblems>({});
  const close = () => {
    setDraft(EMPTY_GUEST);
    setProblems({});
    onClose();
  };
  const save = () => {
    const checked = checkGuest(draft, today);
    if ("problems" in checked) return setProblems(checked.problems);
    run(async () => {
      const res = await addGuest(draft);
      if (!res.success) return refused(res, res.error || "Impossible d’ajouter cette fiche.");
      flash("success", "Fiche ajoutée. Ouvrez-la pour choisir la chambre.");
      close();
    });
  };
  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={(o) => !o && !isPending && close()}
      title="Ajouter un client"
      description="Pour un client sans téléphone : recopiez sa pièce d’identité."
      size="lg"
      footer={
        <SheetActions onCancel={close} cancelDisabled={isPending}>
          <Button onClick={save} isLoading={isPending} loadingText="Ajout" className="justify-center">
            Ajouter la fiche
          </Button>
        </SheetActions>
      }
    >
      <GuestFields
        draft={draft}
        problems={problems}
        lead
        onChange={(d) => {
          setDraft(d);
          setProblems({});
        }}
      />
    </ResponsiveSheet>
  );
}
