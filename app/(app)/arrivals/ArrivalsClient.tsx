"use client";

import { useMemo, useState } from "react";
import { QrCode, UserPlus, UsersRound } from "lucide-react";
import { ArrivalSheet } from "@/components/features/arrivals/ArrivalSheet";
import { NewGuestSheet } from "@/components/features/arrivals/NewGuestSheet";
import { SearchField } from "@/components/features/Forms";
import { Card, CardGrid, Line, Lines, Section, SummaryLine } from "@/components/features/PageParts";
import { EmptyState } from "@/components/features/Panel";
import { ToneBadge } from "@/components/features/StatusBadges";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { countryName, documentKey, matchesGuest, partiesOf, type GuestCheckin, type GuestParty } from "@/lib/checkin";
import { formatTime } from "@/lib/datetime";
import { plural } from "@/lib/format";
import type { HotelRoom } from "@/utils/roomsData";

const dayText = (day: string) => `${day.slice(8)}/${day.slice(5, 7)}/${day.slice(0, 4)}`;
const nameOf = (g: GuestCheckin) => `${g.last_name} ${g.first_name}`;

export function ArrivalsClient({ waiting, staying, earlier, rooms, today }: { waiting: GuestCheckin[]; staying: GuestCheckin[]; earlier: GuestCheckin[]; rooms: HotelRoom[]; today: string }) {
  const [search, setSearch] = useState("");
  const [openParty, setOpenParty] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);

  const visits = useMemo(() => {
    const byDocument = new Map<string, GuestCheckin>();
    for (const g of earlier) if (!byDocument.has(documentKey(g))) byDocument.set(documentKey(g), g);
    return byDocument;
  }, [earlier]);
  const waitingParties = useMemo(() => partiesOf(waiting), [waiting]);
  const stayingParties = useMemo(() => partiesOf(staying), [staying]);
  const found = (parties: GuestParty[]) => (search.trim() ? parties.filter((p) => [p.lead, ...p.others].some((g) => matchesGuest(g, search))) : parties);
  const toHandle = found(waitingParties);
  const inHotel = found(stayingParties);
  const current = [...waitingParties, ...stayingParties].find((p) => p.id === openParty) ?? null;

  return (
    <>
      <SummaryLine
        action={
          <>
            <ButtonLink href="/arrivals/qr" variant="outline" size="touch" leftIcon={<QrCode className="size-4" aria-hidden />}>
              QR code
            </ButtonLink>
            <Button variant="primary" size="touch" leftIcon={<UserPlus className="size-4" aria-hidden />} onClick={() => setAdding(true)}>
              Ajouter
            </Button>
          </>
        }
      >
        {waitingParties.length ? `${plural(waitingParties.length, "fiche")} à traiter` : "Aucune fiche à traiter"}
      </SummaryLine>

      <SearchField label="Rechercher une fiche" placeholder="Code, nom, pièce ou chambre" value={search} onChange={setSearch} autoComplete="off" />

      <Section title="À traiter" count={toHandle.length}>
        {toHandle.length ? (
          <CardGrid>
            {toHandle.map(({ id, lead, others }) => (
              <Card key={id} label={`Ouvrir la fiche de ${nameOf(lead)}`} onClick={() => setOpenParty(id)}>
                <span className="flex items-center justify-between gap-2">
                  {lead.code ? <span className="font-mono text-2xl font-semibold leading-none tracking-widest">{lead.code}</span> : <ToneBadge tone="neutral">Ajoutée à la réception</ToneBadge>}
                  <span className="text-sm text-fg-muted tabular-nums">{formatTime(lead.created_at)}</span>
                </span>
                <span className="mt-3 block font-medium" dir="auto">
                  {nameOf(lead)}
                </span>
                <span className="block text-sm text-fg-muted">
                  {[countryName(lead.nationality), others.length && `+ ${plural(others.length, "adulte")}`, lead.child_count && plural(lead.child_count, "enfant"), lead.departure_date && `départ ${dayText(lead.departure_date)}`].filter(Boolean).join(" · ")}
                </span>
                {[lead, ...others].some((g) => visits.has(documentKey(g))) && (
                  <span className="mt-2">
                    <ToneBadge tone="special">Déjà venu</ToneBadge>
                  </span>
                )}
              </Card>
            ))}
          </CardGrid>
        ) : (
          <EmptyState icon={<UsersRound aria-hidden />} title={search.trim() ? "Aucune fiche trouvée" : "Personne n’attend"} description={search.trim() ? "Demandez au client le code affiché sur son téléphone." : "Une fiche envoyée par un client s’affiche ici aussitôt."} />
        )}
      </Section>

      {inHotel.length > 0 && (
        <Section title="Dans l’hôtel" count={inHotel.length}>
          <Lines>
            {inHotel.map(({ id, lead, others }) => (
              <Line
                key={id}
                title={<span dir="auto">{nameOf(lead)}</span>}
                detail={[`Chambre ${lead.room?.room_number ?? "supprimée"}`, others.length && `+ ${plural(others.length, "adulte")}`, lead.departure_date && `départ ${dayText(lead.departure_date)}`].filter(Boolean).join(" · ")}
                trailing={lead.departure_date && lead.departure_date <= today ? <ToneBadge tone="warning">{lead.departure_date === today ? "Départ aujourd’hui" : "Départ dépassé"}</ToneBadge> : undefined}
                chevron
                onClick={() => setOpenParty(id)}
              />
            ))}
          </Lines>
        </Section>
      )}

      <ArrivalSheet key={openParty ?? "none"} party={current} rooms={rooms} visits={visits} onClose={() => setOpenParty(null)} />
      <NewGuestSheet open={adding} today={today} onClose={() => setAdding(false)} />
    </>
  );
}
