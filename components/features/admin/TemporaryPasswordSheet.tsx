"use client";

import { useState } from "react";
import { createPortal } from "react-dom";
import { Check, Copy, Printer } from "lucide-react";
import { ResponsiveSheet } from "@/components/app/ResponsiveSheet";
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { formatDate, formatTime } from "@/lib/datetime";
import { useHotel } from "@/components/app/HotelLists";
import { APP_NAME } from "@/lib/brand";

/** What a new or reset account hands over to its person. */
export interface HandOver {
  fullName: string;
  username: string;
  password: string;
  /** Deadline of the temporary password. */
  expiresAt: string;
  /** The account opens once HR approves it; the deadline then counts from there. */
  awaitsApproval?: boolean;
}

const deadline = (iso: string) => `${formatDate(iso)} à ${formatTime(iso)}`;

/**
 * Shows a temporary password once, right after creating an account or resetting
 * it, and prints it as a slip for the person. Nothing keeps it: once this closes,
 * only a new reset can show another.
 */
export function TemporaryPasswordSheet({ credentials, onClose }: { credentials: HandOver | null; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const address = typeof window === "undefined" ? "" : window.location.origin;

  const copy = async () => {
    if (!credentials) return;
    try {
      await navigator.clipboard.writeText(
        `Adresse : ${address}\nIdentifiant : ${credentials.username}\nMot de passe temporaire : ${credentials.password}\n${credentials.awaitsApproval ? "À utiliser dès l’accord des RH" : `À utiliser avant le ${deadline(credentials.expiresAt)}`}`
      );
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  return (
    <>
      <ResponsiveSheet
        open={credentials !== null}
        onOpenChange={(o) => {
          if (!o) {
            setCopied(false);
            onClose();
          }
        }}
        title="Mot de passe temporaire"
        description={credentials?.awaitsApproval ? "Le compte s’ouvre dès que les RH l’acceptent : vous serez prévenu." : "Remettez-le à la personne : elle choisira le sien à sa première connexion."}
        footer={
          <div className="flex w-full flex-col-reverse gap-2 sm:flex-row sm:justify-end">
            <Button variant="outline" onClick={copy} leftIcon={copied ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />} className="justify-center">
              {copied ? "Copié" : "Copier"}
            </Button>
            <Button variant="outline" onClick={() => window.print()} leftIcon={<Printer className="size-4" aria-hidden />} className="justify-center">
              Imprimer
            </Button>
            <Button variant="primary" onClick={onClose} className="justify-center">
              C’est transmis
            </Button>
          </div>
        }
      >
        {credentials && (
          <div className="flex flex-col gap-4">
            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2 rounded-lg border border-border bg-surface-raised p-4 text-sm">
              <dt className="text-fg-muted">Personne</dt>
              <dd className="font-medium">{credentials.fullName}</dd>
              <dt className="text-fg-muted">Identifiant</dt>
              <dd className="font-mono font-medium">{credentials.username}</dd>
              <dt className="text-fg-muted">Mot de passe</dt>
              <dd className="select-all font-mono text-base font-semibold tracking-wide">{credentials.password}</dd>
              {!credentials.awaitsApproval && (
                <>
                  <dt className="text-fg-muted">Valable jusqu’au</dt>
                  <dd>{deadline(credentials.expiresAt)}</dd>
                </>
              )}
            </dl>
            <Alert tone="warning">{credentials.awaitsApproval ? "Notez-le : il ne sera plus affiché." : "Il ne sera plus affiché. Passé ce délai ou en cas de perte, générez-en un nouveau."}</Alert>
          </div>
        )}
      </ResponsiveSheet>
      {credentials && typeof document !== "undefined" && createPortal(<Slip credentials={credentials} address={address} />, document.body)}
    </>
  );
}

/** The paper slip: hidden on screen, the only thing printed while it exists (globals.css). */
function Slip({ credentials, address }: { credentials: HandOver; address: string }) {
  const hotel = useHotel();
  return (
    <div className="print-slip" aria-hidden>
      <p className="print-slip__hotel">{hotel.name}</p>
      <h1>Votre accès à {APP_NAME}</h1>
      <p>Bonjour {credentials.fullName},</p>
      <dl>
        <dt>Adresse</dt>
        <dd>{address}</dd>
        <dt>Identifiant</dt>
        <dd className="print-slip__mono">{credentials.username}</dd>
        <dt>Mot de passe temporaire</dt>
        <dd className="print-slip__mono">{credentials.password}</dd>
      </dl>
      <ol>
        <li>Ouvrez l’adresse ci-dessus sur votre téléphone, saisissez votre identifiant et ce mot de passe.</li>
        <li>Choisissez votre propre mot de passe : celui-ci ne servira plus.</li>
        <li>{credentials.awaitsApproval ? "Votre compte s’ouvre dès l’accord des RH : votre chef vous le dira. " : `Connectez-vous avant le ${deadline(credentials.expiresAt)}. Après, demandez-en un nouveau à votre chef de service ou au responsable informatique.`}</li>
      </ol>
      <p className="print-slip__note">Ne le communiquez à personne. Jetez cette feuille une fois connecté.</p>
    </div>
  );
}
