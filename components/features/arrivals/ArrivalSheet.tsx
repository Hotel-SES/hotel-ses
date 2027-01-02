"use client";

import { useEffect, useId, useState } from "react";
import { checkInGuests, correctGuest, dismissGuests, guestSignature } from "@/app/arrival-actions";
import { ResponsiveSheet, SheetActions } from "@/components/app/ResponsiveSheet";
import { Field, TextInput } from "@/components/features/Forms";
import { ToneBadge } from "@/components/features/StatusBadges";
import { SkeletonRegion } from "@/components/features/skeletons/shapes";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useActions } from "@/hooks/useActions";
import { SIGNATURE_HEIGHT, SIGNATURE_WIDTH, countryName, documentKey, guestDraft, guestForm, type GuestCheckin, type GuestDraft, type GuestParty, type GuestProblems } from "@/lib/checkin";
import { CHECKIN_TEXT } from "@/lib/checkin-text";
import { formatDate, formatDateTime } from "@/lib/datetime";
import { CLEANING_LABEL, floorLabel, isOutOfService } from "@/lib/rooms";
import { cn } from "@/lib/utils";
import type { HotelRoom } from "@/utils/roomsData";
import { GuestFields } from "./GuestFields";

const FR = CHECKIN_TEXT.fr;
const dayText = (day: string) => `${day.slice(8)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;

function Signature({ guestId }: { guestId: number }) {
  const [path, setPath] = useState<string | null | undefined>(undefined);
  useEffect(() => {
    let left = false;
    guestSignature(guestId)
      .then((res) => !left && setPath(res.success ? res.data.signature : null))
      .catch(() => !left && setPath(null));
    return () => {
      left = true;
    };
  }, [guestId]);
  if (path === null) return <span className="text-fg-muted">Non disponible</span>;
  if (path === undefined)
    return (
      <SkeletonRegion label="Chargement de la signature…">
        <Skeleton className="h-20 max-w-full rounded-lg" style={{ aspectRatio: `${SIGNATURE_WIDTH} / ${SIGNATURE_HEIGHT}` }} />
      </SkeletonRegion>
    );
  return (
    <svg viewBox={`0 0 ${SIGNATURE_WIDTH} ${SIGNATURE_HEIGHT}`} role="img" aria-label="Signature du client" className="h-20 max-w-full rounded-lg border border-border">
      <path d={path} fill="none" stroke="currentColor" strokeWidth={5} strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function ArrivalSheet({ party, rooms, visits, onClose }: { party: GuestParty | null; rooms: HotelRoom[]; visits: ReadonlyMap<string, GuestCheckin>; onClose: () => void }) {
  const { run, refused, flash, isPending } = useActions();
  const id = useId();
  const [verified, setVerified] = useState<ReadonlySet<number>>(new Set());
  const [editing, setEditing] = useState<{ guest: GuestCheckin; draft: GuestDraft; problems: GuestProblems } | null>(null);
  const [number, setNumber] = useState("");

  const people = party ? [party.lead, ...party.others] : [];
  const waiting = party?.lead.status === "WAITING";
  const room = rooms.find((r) => r.room_number.toLowerCase() === number.trim().toLowerCase());
  const out = room !== undefined && isOutOfService(room) && !room.is_occupied;
  const allVerified = people.every((g) => verified.has(g.id));
  const ready = rooms.filter((r) => !r.is_occupied && !isOutOfService(r) && r.cleaning_status === "CLEAN");
  const ids = people.map((g) => g.id);

  const roomNote = !number.trim()
    ? `${ready.length} libres et propres`
    : !room
      ? "Cette chambre n’existe pas"
      : out
        ? "Hors service"
        : room.is_occupied
          ? "Occupée : ces clients rejoindront le séjour en cours"
          : `Libre · ${CLEANING_LABEL[room.cleaning_status]} · ${floorLabel(room.floor)}`;

  const saveCorrection = () => {
    if (!editing) return;
    run(async () => {
      const res = await correctGuest(editing.guest.id, editing.draft, guestForm(editing.guest));
      if (!res.success) {
        if ("problems" in res && res.problems) setEditing({ ...editing, problems: res.problems });
        else setEditing(null);
        return refused(res, res.error || "Impossible de corriger cette fiche.");
      }
      setEditing(null);
      flash("success", "Fiche corrigée");
    });
  };
  const checkIn = () => {
    if (!room) return;
    run(async () => {
      const res = await checkInGuests(ids, room.id, room.is_occupied);
      if (!res.success) return refused(res, res.error || "Impossible d’enregistrer l’arrivée.");
      flash("success", `Chambre ${room.room_number} : arrivée enregistrée`);
      onClose();
    });
  };
  const dismiss = () =>
    run(async () => {
      const res = await dismissGuests(ids, true);
      if (!res.success) return refused(res, res.error || "Impossible d’écarter cette fiche.");
      onClose();
      flash("success", "Fiche écartée", {
        label: "Annuler",
        onClick: () =>
          run(async () => {
            const undone = await dismissGuests(ids, false);
            if (!undone.success) refused(undone, undone.error || "Impossible d’annuler.");
          }),
      });
    });

  const footer = editing ? (
    <SheetActions onCancel={() => setEditing(null)} cancelDisabled={isPending}>
      <Button onClick={saveCorrection} isLoading={isPending} loadingText="Enregistrement" className="justify-center">
        Enregistrer
      </Button>
    </SheetActions>
  ) : waiting ? (
    <SheetActions
      onCancel={onClose}
      cancelDisabled={isPending}
      cancelLabel="Fermer"
      secondary={
        <Button variant="ghost" disabled={isPending} onClick={dismiss} className="w-full justify-center">
          Écarter
        </Button>
      }
    >
      <Button onClick={checkIn} disabled={!room || out || !allVerified} isLoading={isPending} loadingText="Enregistrement" className="justify-center">
        {room?.is_occupied ? `Ajouter à la chambre ${room.room_number}` : "Enregistrer l’arrivée"}
      </Button>
    </SheetActions>
  ) : undefined;

  const lead = party?.lead;
  return (
    <ResponsiveSheet
      open={party !== null}
      onOpenChange={(o) => !o && !isPending && onClose()}
      title={editing ? "Corriger la fiche" : lead ? (waiting ? (lead.code ? `Fiche ${lead.code}` : "Fiche") : `Chambre ${lead.room?.room_number ?? ""}`) : ""}
      description={lead && !editing ? (waiting ? `Reçue le ${formatDateTime(lead.created_at)}` : `Arrivée le ${formatDateTime(lead.checked_in_at ?? lead.created_at)}`) : undefined}
      size="lg"
      footer={footer}
    >
      {editing ? (
        <GuestFields draft={editing.draft} problems={editing.problems} lead={editing.guest.is_lead} onChange={(draft) => setEditing({ ...editing, draft, problems: {} })} />
      ) : (
        lead && (
          <div className="flex flex-col gap-5">
            <ul className="flex flex-col gap-3">
              {people.map((g) => {
                const earlier = waiting ? visits.get(documentKey(g)) : undefined;
                return (
                  <li key={g.id} className="rounded-xl border border-border p-4">
                    <div className="flex items-start justify-between gap-3">
                      <p className="min-w-0 text-base font-semibold" dir="auto">
                        {g.last_name} {g.first_name}
                      </p>
                      <Button variant="ghost" size="sm" disabled={isPending} onClick={() => setEditing({ guest: g, draft: guestDraft(g), problems: {} })}>
                        Corriger
                      </Button>
                    </div>
                    <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
                      <Detail label={FR.documents[g.document_type]}>
                        <span className="font-mono text-base font-semibold tracking-wide">{g.document_number}</span>
                      </Detail>
                      <Detail label="Né(e) le">{dayText(g.birth_date)}</Detail>
                      <Detail label="Nationalité">{countryName(g.nationality)}</Detail>
                    </dl>
                    {earlier && (
                      <p className="mt-2 flex flex-wrap items-center gap-2 text-sm text-fg-secondary">
                        <ToneBadge tone="special">Déjà venu</ToneBadge>
                        {`le ${formatDate(earlier.checked_in_at ?? earlier.created_at)}${earlier.room ? `, chambre ${earlier.room.room_number}` : ""}`}
                        {documentNameDiffers(earlier, g) && <span dir="auto">{`sous le nom ${earlier.last_name} ${earlier.first_name}`}</span>}
                      </p>
                    )}
                    {waiting && (
                      <label className="mt-3 flex min-h-11 cursor-pointer items-center gap-3 border-t border-border pt-3 text-sm font-medium">
                        <input
                          type="checkbox"
                          className="size-5 shrink-0"
                          checked={verified.has(g.id)}
                          onChange={(e) =>
                            setVerified((prev) => {
                              const next = new Set(prev);
                              if (e.target.checked) next.add(g.id);
                              else next.delete(g.id);
                              return next;
                            })
                          }
                        />
                        Pièce d’identité vérifiée
                      </label>
                    )}
                  </li>
                );
              })}
            </ul>

            <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-sm">
              {lead.child_count > 0 && <Detail label="Enfants">{lead.child_count}</Detail>}
              {lead.departure_date && <Detail label="Départ prévu">{dayText(lead.departure_date)}</Detail>}
              {lead.phone && (
                <Detail label="Téléphone">
                  <span dir="ltr">{lead.phone}</span>
                </Detail>
              )}
              {lead.home_address && (
                <Detail label="Adresse">
                  <span dir="auto">{lead.home_address}</span>
                </Detail>
              )}
              {lead.source === "guest" && <Detail label="Langue">{CHECKIN_TEXT[lead.language].name}</Detail>}
              {lead.source === "guest" && (
                <Detail label="Signature">
                  <Signature key={lead.id} guestId={lead.id} />
                </Detail>
              )}
            </dl>

            {waiting && (
              <Field label="Chambre" htmlFor={`${id}-room`}>
                <TextInput id={`${id}-room`} list={`${id}-rooms`} inputMode="numeric" autoComplete="off" placeholder="Numéro" value={number} onChange={(e) => setNumber(e.target.value)} aria-describedby={`${id}-room-note`} />
                <datalist id={`${id}-rooms`}>
                  {ready.map((r) => (
                    <option key={r.id} value={r.room_number} />
                  ))}
                </datalist>
                <p id={`${id}-room-note`} aria-live="polite" className={cn("text-sm", number.trim() && (!room || out) ? "text-danger" : room && (room.is_occupied || room.cleaning_status !== "CLEAN") ? "text-warning" : "text-fg-muted")}>
                  {roomNote}
                </p>
              </Field>
            )}
          </div>
        )
      )}
    </ResponsiveSheet>
  );
}

const documentNameDiffers = (a: GuestCheckin, b: GuestCheckin) => a.last_name.toLowerCase() !== b.last_name.toLowerCase() || a.first_name.toLowerCase() !== b.first_name.toLowerCase();

function Detail({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <>
      <dt className="text-fg-muted">{label}</dt>
      <dd className="min-w-0 break-words">{children}</dd>
    </>
  );
}
