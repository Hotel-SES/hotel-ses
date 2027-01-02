"use client";

import { useMemo, useState } from "react";
import { Camera, Gift, Pencil, Plus } from "lucide-react";
import { SearchField } from "@/components/features/Forms";
import { FinishSheet } from "@/components/features/guest-services/FinishSheet";
import { ReadySheet } from "@/components/features/guest-services/ReadySheet";
import { LevelBadge, ServiceSummary } from "@/components/features/guest-services/ServiceSummary";
import { ServiceSheet } from "@/components/features/guest-services/ServiceSheet";
import { Card, CardGrid, Section, ShowMore, SummaryLine } from "@/components/features/PageParts";
import { EmptyState, PageStack } from "@/components/features/Panel";
import { Button } from "@/components/ui/button";
import { TabBar } from "@/components/ui/tab-bar";
import { useUrlFilters } from "@/hooks/useUrlFilters";
import { formatIncidentDate, plural } from "@/lib/format";
import { byPeriod, servicePhotoUrl, type GuestService } from "@/lib/guest-services";
import { guestServiceCatalog, type GuestServiceItem } from "@/lib/lists";
import { inOrder } from "@/lib/photos";
import { matchesWords } from "@/lib/search";
import type { HotelRoom } from "@/utils/roomsData";

const FILTERS = { onglet: "preparer" };
const PAGE = 24;

export function GuestServicesClient({ open, ready, types, rooms, mayPrepare, now }: { open: GuestService[]; ready: GuestService[]; types: GuestServiceItem[]; rooms: HotelRoom[] | null; mayPrepare: boolean; now: number }) {
  const catalog = useMemo(() => guestServiceCatalog(types), [types]);
  const [filters, setFilters] = useUrlFilters(FILTERS);
  const tab = filters.onglet === "prets" ? "prets" : "preparer";
  const [search, setSearch] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [form, setForm] = useState<{ key: number; service?: GuestService } | null>(null);
  const [finishing, setFinishing] = useState<GuestService | null>(null);
  const [viewing, setViewing] = useState<GuestService | null>(null);
  const openForm = (service?: GuestService) => setForm((prev) => ({ key: (prev?.key ?? 0) + 1, service }));

  const periods = byPeriod(open, now);
  const found = search.trim() ? ready.filter((s) => matchesWords([s.room.room_number, catalog.label(s.type), s.note, s.done_note].join(" "), search)) : ready;

  return (
    <PageStack>
      <SummaryLine
        action={
          rooms && (
            <Button variant="primary" size="touch" onClick={() => openForm()} leftIcon={<Plus className="size-4" aria-hidden />}>
              Nouveau service
            </Button>
          )
        }
      >
        {open.length ? `${plural(open.length, "service")} à préparer` : "Aucun service à préparer"}
      </SummaryLine>

      <TabBar
        label="Services clients"
        tabs={[
          { id: "preparer", label: "À préparer", count: open.length },
          { id: "prets", label: "Prêts" },
        ]}
        value={tab}
        onChange={(onglet) => setFilters({ onglet })}
      />

      {tab === "preparer" ? (
        periods.length ? (
          periods.map(({ period, services }) => (
            <Section key={period} title={period} count={services.length}>
              <CardGrid>
                {services.map((service) => (
                  <Card
                    key={service.id}
                    footer={
                      (mayPrepare || rooms) && (
                        <div className="flex gap-2">
                          {mayPrepare && (
                            <Button variant="primary" size="lg" className="flex-1 justify-center px-3" aria-label={`C’est prêt, chambre ${service.room.room_number}`} onClick={() => setFinishing(service)} leftIcon={<Camera className="size-4" aria-hidden />}>
                              C’est prêt
                            </Button>
                          )}
                          {rooms && (
                            <Button variant="outline" size="lg" className="flex-1 justify-center px-3" aria-label={`Modifier, chambre ${service.room.room_number}`} onClick={() => openForm(service)} leftIcon={<Pencil className="size-4" aria-hidden />}>
                              Modifier
                            </Button>
                          )}
                        </div>
                      )
                    }
                  >
                    <ServiceSummary service={service} type={catalog.label(service.type)} now={now} />
                  </Card>
                ))}
              </CardGrid>
            </Section>
          ))
        ) : (
          <EmptyState icon={<Gift aria-hidden />} title="Rien à préparer" description={rooms ? "« Nouveau service » envoie la demande d’un client à la gouvernante." : "Les services demandés par la réception s’affichent ici aussitôt."} />
        )
      ) : (
        <>
          <SearchField label="Rechercher un service" placeholder="Chambre ou service" value={search} onChange={setSearch} autoComplete="off" />
          {found.length ? (
            <div>
              <CardGrid>
                {found.slice(0, shown).map((service) => (
                  <ReadyCard key={service.id} service={service} type={catalog.label(service.type)} onOpen={() => setViewing(service)} />
                ))}
              </CardGrid>
              <ShowMore left={found.length - shown} onClick={() => setShown((n) => n + PAGE)} />
            </div>
          ) : (
            <EmptyState icon={<Camera aria-hidden />} title={search.trim() ? "Aucun service trouvé" : "Aucun service terminé"} description={search.trim() ? undefined : "La photo de chaque service prêt s’affiche ici."} />
          )}
        </>
      )}

      {rooms && form && <ServiceSheet key={form.key} service={form.service} rooms={rooms} catalog={catalog} now={now} />}
      <FinishSheet key={finishing ? `finish-${finishing.id}` : "finish"} service={finishing && (open.find((s) => s.id === finishing.id) ?? finishing)} type={finishing ? catalog.label(finishing.type) : ""} now={now} onClose={() => setFinishing(null)} />
      <ReadySheet service={viewing} type={viewing ? catalog.label(viewing.type) : ""} mayReopen={mayPrepare || rooms !== null} onClose={() => setViewing(null)} />
    </PageStack>
  );
}

function ReadyCard({ service, type, onOpen }: { service: GuestService; type: string; onOpen: () => void }) {
  const photos = inOrder(service.photos);
  const at = formatIncidentDate(service.closed_at);
  return (
    <Card label={`${type}, chambre ${service.room.room_number} : voir les photos`} onClick={onOpen}>
      {photos.length > 0 && (
        <span className="relative mb-3 block aspect-[4/3] overflow-hidden rounded-lg bg-surface-hover">
          <img src={servicePhotoUrl(photos[0].id)} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
          {photos.length > 1 && <span className="absolute bottom-2 right-2 rounded-full bg-black/60 px-2 py-0.5 text-xs font-semibold text-white">{plural(photos.length, "photo")}</span>}
        </span>
      )}
      <span className="flex items-center justify-between gap-2">
        <span className="text-xl font-semibold leading-none tabular-nums tracking-tight">{service.room.room_number}</span>
        <LevelBadge level={service.guest_level} />
      </span>
      <span className="mt-1.5 block text-sm font-medium">{type}</span>
      <span className="block text-sm text-fg-muted">{["Prêt", at.relative.toLowerCase(), at.time, service.closed_by?.full_name].filter(Boolean).join(" · ")}</span>
    </Card>
  );
}
