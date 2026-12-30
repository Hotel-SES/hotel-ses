"use client";

import { useSyncExternalStore } from "react";
import { createPortal } from "react-dom";
import { ExternalLink, Printer, QrCode } from "lucide-react";
import { setGuestFormOpen } from "@/app/arrival-actions";
import { useHotel } from "@/components/app/HotelLists";
import { BackLink } from "@/components/features/PageParts";
import { EmptyState, Panel } from "@/components/features/Panel";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { useActions } from "@/hooks/useActions";
import { useConfirm } from "@/hooks/useConfirm";
import { CHECKIN_LANGUAGES } from "@/lib/checkin";
import { CHECKIN_TEXT } from "@/lib/checkin-text";

const never = () => () => {};

export function QrClient({ code, address, svg, canManage }: { code: string | null; address: string | null; svg: string | null; canManage: boolean }) {
  const hotel = useHotel();
  const actions = useActions();
  const { ask, element } = useConfirm(actions);
  const mounted = useSyncExternalStore(never, () => true, () => false);

  const change = async (open: boolean, message: string) => {
    const res = await setGuestFormOpen(open, code);
    if (!res.success) return actions.refused(res, res.error || "Impossible de changer le formulaire.");
    actions.flash("success", message);
  };

  return (
    <>
      <BackLink href="/arrivals">Arrivées</BackLink>
      {svg && address ? (
        <Panel title="QR code à poser à la réception" description="Le client le scanne, remplit sa fiche dans sa langue, et elle s’affiche dans Arrivées.">
          <div className="flex flex-col items-center gap-5">
            <div role="img" aria-label="QR code du formulaire d’arrivée" className="w-full max-w-72 overflow-hidden rounded-xl bg-white" dangerouslySetInnerHTML={{ __html: svg }} />
            <div className="flex flex-wrap justify-center gap-2">
              <Button leftIcon={<Printer className="size-4" aria-hidden />} onClick={() => window.print()}>
                Imprimer l’affiche
              </Button>
              <ButtonLink href={address} target="_blank" variant="outline" leftIcon={<ExternalLink className="size-4" aria-hidden />}>
                Voir le formulaire
              </ButtonLink>
            </div>
            {canManage && (
              <div className="flex flex-wrap justify-center gap-2">
                <Button
                  variant="ghost"
                  disabled={actions.isPending}
                  onClick={() => ask({ title: "Créer un nouveau QR code ?", description: "L’affiche actuelle ne marchera plus : il faudra imprimer la nouvelle.", confirmLabel: "Nouveau QR code", tone: "primary", action: () => change(true, "Nouveau QR code prêt à imprimer") })}
                >
                  Nouveau QR code
                </Button>
                <Button
                  variant="ghost"
                  disabled={actions.isPending}
                  onClick={() => ask({ title: "Fermer le formulaire ?", description: "Les clients ne pourront plus envoyer de fiche. Les fiches déjà reçues restent.", confirmLabel: "Fermer", tone: "danger", action: () => change(false, "Formulaire fermé") })}
                >
                  Fermer le formulaire
                </Button>
              </div>
            )}
          </div>
        </Panel>
      ) : (
        <Panel>
          <EmptyState icon={<QrCode aria-hidden />} title="Le formulaire est fermé" description={canManage ? "Ouvrez-le pour obtenir le QR code à imprimer." : "Un administrateur peut l’ouvrir depuis cette page."} />
          {canManage && (
            <div className="flex justify-center pb-4">
              <Button isLoading={actions.isPending} loadingText="Ouverture" onClick={() => actions.run(() => change(true, "Formulaire ouvert"))}>
                Ouvrir le formulaire
              </Button>
            </div>
          )}
        </Panel>
      )}
      {element}
      {mounted &&
        svg &&
        createPortal(
          <div className="print-slip checkin-poster">
            <p className="checkin-poster__hotel">{hotel.name}</p>
            <div dangerouslySetInnerHTML={{ __html: svg }} />
            <ul>
              {CHECKIN_LANGUAGES.map((l) => (
                <li key={l} lang={l} dir={l === "ar" ? "rtl" : "ltr"}>
                  {CHECKIN_TEXT[l].scan}
                </li>
              ))}
            </ul>
          </div>,
          document.body
        )}
    </>
  );
}
