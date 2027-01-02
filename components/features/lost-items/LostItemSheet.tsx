"use client";

import { useId, useState } from "react";
import { Trash2 } from "lucide-react";
import { addLostItem, editLostItem, removeLostItem } from "@/app/lost-item-actions";
import { ResponsiveSheet, SheetActions } from "@/components/app/ResponsiveSheet";
import { Field, TextInput } from "@/components/features/Forms";
import { PhotoPicker } from "@/components/features/RequestPhotos";
import { Button } from "@/components/ui/button";
import { useActions } from "@/hooks/useActions";
import { LOST_OBJECT_MAX, LOST_PLACE_MAX, checkLostItem, lostItemText, lostPhotoUrl, type LostItem, type LostItemDraft } from "@/lib/lost-items";
import { sendLostPhoto } from "@/lib/send-photos";

export function LostItemSheet({ item, onClose }: { item?: LostItem; onClose: () => void }) {
  const id = useId();
  const { run, refused, flash, isPending } = useActions();
  const [draft, setDraft] = useState<LostItemDraft>(() => (item ? lostItemText(item) : { object: "", found_where: "", left_where: "" }));
  const [files, setFiles] = useState<File[]>([]);
  const [tried, setTried] = useState(false);
  const [removing, setRemoving] = useState(false);
  const checked = checkLostItem(draft);
  const problem = "problem" in checked ? checked.problem : null;
  const photo = item ? lostPhotoUrl(item) : null;
  const text = (key: keyof LostItemDraft) => ({ value: draft[key], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setDraft((d) => ({ ...d, [key]: e.target.value })) });

  const save = () => {
    setTried(true);
    if (problem) return;
    run(async () => {
      const res = item ? await editLostItem(item.id, draft, lostItemText(item)) : await addLostItem(draft);
      if (!res.success) {
        refused(res, res.error || "L’objet n’a pas été enregistré.");
        if ("stale" in res) onClose();
        return;
      }
      const unsent = files[0] ? await sendLostPhoto(res.data.id, files[0]) : null;
      if (unsent) flash("danger", `L’objet est enregistré, mais pas sa photo : ${unsent}`);
      else flash("success", item ? "Objet modifié." : "Objet trouvé enregistré.");
      onClose();
    });
  };
  const remove = () =>
    run(async () => {
      const res = await removeLostItem(item!.id);
      if (!res.success) refused(res, res.error || "L’objet n’a pas été supprimé.");
      else flash("success", "Objet supprimé.");
      onClose();
    });

  return (
    <ResponsiveSheet
      open
      onOpenChange={(o) => !o && !isPending && onClose()}
      title={item ? "Modifier l’objet trouvé" : "Objet trouvé"}
      description={item ? undefined : "Il reste dans « Objets trouvés » jusqu’à ce qu’il soit rendu."}
      footer={
        <SheetActions
          onCancel={onClose}
          cancelDisabled={isPending}
          secondary={
            item &&
            item.reported_on === null && (
              <Button variant={removing ? "destructive" : "ghost"} className="w-full justify-center" disabled={isPending} onClick={() => (removing ? remove() : setRemoving(true))} onBlur={() => setRemoving(false)} leftIcon={<Trash2 className="size-4" aria-hidden />}>
                {removing ? "Confirmer la suppression" : "Supprimer"}
              </Button>
            )
          }
        >
          <Button type="submit" form={`${id}-form`} isLoading={isPending} loadingText="Envoi" className="justify-center">
            Enregistrer
          </Button>
        </SheetActions>
      }
    >
      <form
        id={`${id}-form`}
        className="flex flex-col gap-5"
        onSubmit={(e) => {
          e.preventDefault();
          save();
        }}
      >
        <Field label="Objet" htmlFor={`${id}-object`}>
          <TextInput id={`${id}-object`} autoComplete="off" maxLength={LOST_OBJECT_MAX} placeholder="ex. montre argentée" {...text("object")} />
        </Field>
        <Field label="Trouvé où" htmlFor={`${id}-found`}>
          <TextInput id={`${id}-found`} autoComplete="off" maxLength={LOST_PLACE_MAX} placeholder="ex. chambre 2031, table de nuit" {...text("found_where")} />
        </Field>
        <Field label="Laissé où" htmlFor={`${id}-left`}>
          <TextInput id={`${id}-left`} autoComplete="off" maxLength={LOST_PLACE_MAX} placeholder="ex. bureau de la gouvernante" {...text("left_where")} />
        </Field>
        {photo && !files.length && <img src={photo} alt={`Photo : ${item!.object}`} className="max-h-48 self-start rounded-lg border border-border object-contain" />}
        <PhotoPicker title={photo ? "Remplacer la photo" : "Photo de l’objet"} max={1} files={files} onChange={setFiles} />
        {tried && problem && (
          <p role="alert" className="text-sm text-danger">
            {problem}
          </p>
        )}
      </form>
    </ResponsiveSheet>
  );
}
