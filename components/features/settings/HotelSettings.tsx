"use client";

import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ImageUp, Save, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ResponsiveSheet } from "@/components/app/ResponsiveSheet";
import { Line, Lines, Section } from "@/components/features/PageParts";
import { Field, TextArea, TextInput } from "@/components/features/Forms";
import { HotelLogo } from "@/components/app/HotelLogo";
import { prepareHotelLogo, removeHotelLogo, setHotelLogo, updateHotelIdentity } from "@/app/hotel-actions";
import { useActions } from "@/hooks/useActions";
import { isOffline, OFFLINE_MESSAGE } from "@/lib/connection";
import { HOTEL_BUCKET, HOTEL_DESCRIPTION_MAX, HOTEL_NAME_MAX, HOTEL_PLACE_MAX, LOGO_TYPES, logoProblem, REPORT_REFERENCE_MAX, type Hotel } from "@/lib/hotel";
import { createClient } from "@/utils/supabase/client";

export function HotelSettings({ hotel }: { hotel: Hotel }) {
  const id = useId();
  const router = useRouter();
  const { run, runForResult, refused, flash, isPending } = useActions();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState(hotel.name);
  const [description, setDescription] = useState(hotel.description);
  const [city, setCity] = useState(hotel.city);
  const [country, setCountry] = useState(hotel.country);
  const [reference, setReference] = useState(hotel.floor_report_reference);
  const file = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const changed = name !== hotel.name || description !== hotel.description || city !== hotel.city || country !== hotel.country || reference !== hotel.floor_report_reference;
  const busy = isPending || uploading;
  const logo = hotel.logo_path;

  const save = () =>
    runForResult(async () => {
      const res = await updateHotelIdentity({ name, description, city, country, floor_report_reference: reference }, { name: hotel.name, description: hotel.description, city: hotel.city, country: hotel.country, floor_report_reference: hotel.floor_report_reference });
      if (!res.success) {
        refused(res, res.error || "La fiche de l’hôtel n’a pas été enregistrée.");
        return false;
      }
      router.refresh();
      flash("success", "Fiche de l’hôtel enregistrée.");
      return true;
    });

  const upload = async (picked: File) => {
    const problem = logoProblem(picked.type, picked.size);
    if (problem) return flash("danger", problem);
    if (isOffline()) return flash("danger", OFFLINE_MESSAGE);
    setUploading(true);
    try {
      const ticket = await prepareHotelLogo({ type: picked.type, size: picked.size });
      if (!ticket.success) return flash("danger", ticket.error || "Impossible d’envoyer le logo.");
      const { error } = await createClient().storage.from(HOTEL_BUCKET).uploadToSignedUrl(ticket.data.path, ticket.data.token, picked, { contentType: picked.type });
      if (error) return flash("danger", "Impossible d’envoyer le logo. Réessayez.");
      const res = await setHotelLogo(ticket.data.path, hotel.logo_path);
      if (!res.success) return refused(res, res.error || "Le logo n’a pas été enregistré.");
      router.refresh();
      flash("success", "Logo changé.");
    } catch {
      flash("danger", "Connexion perdue : le logo n’a peut-être pas été changé.");
      router.refresh();
    } finally {
      setUploading(false);
      if (file.current) file.current.value = "";
    }
  };

  const remove = (seen: string) =>
    run(async () => {
      const res = await removeHotelLogo(seen);
      if (!res.success) return refused(res, res.error || "Le logo n’a pas été retiré.");
      router.refresh();
      flash("success", "Logo retiré : l’initiale de l’hôtel s’affiche à sa place.");
    });

  return (
    <Section title="Hôtel">
      <Lines>
        <Line lead={<HotelLogo hotel={hotel} className="size-10 rounded-xl text-base" />} title={hotel.name} detail={[hotel.city, hotel.country].filter(Boolean).join(", ")} onClick={() => setOpen(true)} chevron />
      </Lines>
      <ResponsiveSheet open={open} onOpenChange={(next) => !busy && setOpen(next)} title="Hôtel" description="À la connexion, dans le menu, sur les fiches imprimées et les rapports." size="lg">
      <div className="flex flex-col gap-5">
        <div className="flex flex-wrap items-center gap-4">
          <HotelLogo hotel={hotel} className="size-16 rounded-2xl text-2xl" />
          <div className="flex min-w-0 flex-col gap-2">
            <p className="text-sm text-fg-muted">PNG, JPEG ou WebP, 1 Mo au plus. Une image carrée s’affiche le mieux.</p>
            <div className="flex flex-wrap gap-2">
              <input
                ref={file}
                id={`${id}-logo`}
                type="file"
                accept={Object.keys(LOGO_TYPES).join(",")}
                className="sr-only"
                tabIndex={-1}
                onChange={(e) => {
                  const picked = e.target.files?.[0];
                  if (picked) void upload(picked);
                }}
              />
              <Button type="button" variant="outline" size="touch" isLoading={uploading} loadingText="Envoi" disabled={busy} onClick={() => file.current?.click()} leftIcon={<ImageUp className="size-4" aria-hidden />}>
                {hotel.logo_path ? "Changer le logo" : "Ajouter un logo"}
              </Button>
              {logo && (
                <Button type="button" variant="ghost" size="touch" disabled={busy} onClick={() => remove(logo)} leftIcon={<Trash2 className="size-4 text-danger" aria-hidden />}>
                  Retirer
                </Button>
              )}
            </div>
          </div>
        </div>

        <form
          className="flex flex-col gap-4"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <Field label="Nom" htmlFor={`${id}-name`}>
            <TextInput id={`${id}-name`} required minLength={2} maxLength={HOTEL_NAME_MAX} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Description" htmlFor={`${id}-description`} hint={`Facultatif. ${description.length} / ${HOTEL_DESCRIPTION_MAX} caractères.`}>
            <TextArea id={`${id}-description`} maxLength={HOTEL_DESCRIPTION_MAX} value={description} onChange={(e) => setDescription(e.target.value)} />
          </Field>
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Ville" htmlFor={`${id}-city`}>
              <TextInput id={`${id}-city`} maxLength={HOTEL_PLACE_MAX} autoComplete="address-level2" value={city} onChange={(e) => setCity(e.target.value)} />
            </Field>
            <Field label="Pays" htmlFor={`${id}-country`}>
              <TextInput id={`${id}-country`} required minLength={2} maxLength={HOTEL_PLACE_MAX} autoComplete="country-name" value={country} onChange={(e) => setCountry(e.target.value)} />
            </Field>
          </div>
          <Field label="Référence du rapport étages" htmlFor={`${id}-reference`} hint="Facultatif. Imprimée en haut à droite de la feuille : identification, révision, date d’application.">
            <TextArea id={`${id}-reference`} maxLength={REPORT_REFERENCE_MAX} value={reference} onChange={(e) => setReference(e.target.value)} />
          </Field>
          <div className="flex justify-end">
            <Button type="submit" variant="primary" size="touch" isLoading={isPending && !uploading} loadingText="Enregistrement" disabled={!changed || busy} leftIcon={<Save className="size-4" aria-hidden />}>
              Enregistrer
            </Button>
          </div>
        </form>
      </div>
      </ResponsiveSheet>
    </Section>
  );
}
