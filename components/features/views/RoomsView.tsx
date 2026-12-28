"use client";

import { memo, useMemo, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import type { HotelRoom, Reclamation } from "@/utils/roomsData";
import { EmptyState, PageStack } from "@/components/features/Panel";
import { SearchAndFilters, SearchInput, SelectField } from "@/components/features/Filters";
import { Card, CardGrid, Section } from "@/components/features/PageParts";
import { RoomGrid } from "@/components/features/RoomGrid";
import { ToneBadge } from "@/components/features/StatusBadges";
import { TabBar } from "@/components/ui/tab-bar";
import { useBlocks, useProblems } from "@/components/app/HotelLists";
import { byUrgency, countRoomsNeedingAttention, isOpenTicket } from "@/lib/tickets";
import { blockOptions as blockOptionsFor, CLEANING_LABEL, CLEANING_TONE, floorLabel, floorOptions as floorOptionsFor, isOutOfService, matchesRoomFilter, roomStatusCounts, ticketStatsByRoom, type RoomFilter } from "@/lib/rooms";
import { plural } from "@/lib/format";
import { cn } from "@/lib/utils";
import { useUrlFilters } from "@/hooks/useUrlFilters";

const ROOM_FILTERS = { q: "", floor: "ALL", block: "ALL", status: "ATTENTION" };

const STATUS_OPTIONS: readonly { value: RoomFilter; label: string }[] = [
  { value: "ALL", label: "Toutes" },
  { value: "ATTENTION", label: "À traiter" },
  { value: "DIRTY", label: "À nettoyer" },
  { value: "IN_CLEANING", label: "En nettoyage" },
  { value: "VACANT_CLEAN", label: "Prêtes" },
  { value: "VACANT", label: "Libres" },
  { value: "OCCUPIED", label: "Occupées" },
  { value: "OUT_OF_SERVICE", label: "Hors service" },
];
const TAB_IDS: readonly RoomFilter[] = ["ATTENTION", "VACANT_CLEAN", "OCCUPIED", "ALL"];

/** With it (people who may change the cleaning state), « Sélectionner » makes a tap tick a room instead of opening it. */
export interface RoomSelection {
  active: boolean;
  picked: ReadonlySet<number>;
  setActive: (on: boolean) => void;
  /** Ticks these rooms, or unticks them when they are all ticked already. */
  toggleAll: (rooms: readonly HotelRoom[]) => void;
  /** What to do with the ticked rooms (a SelectionBar). */
  bar: ReactNode;
}

/**
 * The rooms: first what needs doing (open problems, then rooms to clean), the plan of
 * the hotel in the other tabs. Filters live in the URL (`/rooms?status=DIRTY&floor=1`):
 * a refresh, Back or a shared link keeps them. A number typed looks in every room.
 */
export const RoomsView = memo(function RoomsView({
  rooms,
  tickets,
  onSelectRoom,
  selection,
}: {
  rooms: readonly HotelRoom[];
  tickets: readonly Reclamation[];
  /** A tap on a room: opens it, or ticks it in select mode. */
  onSelectRoom: (room: HotelRoom) => void;
  selection?: RoomSelection;
}) {
  const [filters, setFilters] = useUrlFilters(ROOM_FILTERS);
  const status = filters.status as RoomFilter;
  const setStatus = (value: RoomFilter) => setFilters({ status: value });
  const search = filters.q;
  const setSearch = (value: string) => setFilters({ q: value });
  const floor: number | "ALL" = filters.floor === "ALL" ? "ALL" : Number(filters.floor);
  const setFloor = (value: number | "ALL") => setFilters({ floor: String(value) });
  const block = filters.block;
  const setBlock = (value: string) => setFilters({ block: value });

  const stats = useMemo(() => ticketStatsByRoom(tickets), [tickets]);
  const counts = useMemo(() => roomStatusCounts(rooms), [rooms]);
  const attention = useMemo(() => countRoomsNeedingAttention(rooms, tickets), [rooms, tickets]);

  const floorOptions = useMemo(() => floorOptionsFor(rooms), [rooms]);
  const blockList = useBlocks();
  const blockOptions = useMemo(() => blockOptionsFor(rooms, blockList.label, blockList.order), [rooms, blockList]);

  const problems = useProblems();
  const openByRoom = useMemo(() => {
    const map = new Map<number, Reclamation[]>();
    for (const t of tickets.filter(isOpenTicket).sort(byUrgency)) if (t.room_id !== null) map.set(t.room_id, [...(map.get(t.room_id) ?? []), t]);
    return map;
  }, [tickets]);
  const shownStatus: RoomFilter = search.trim() ? "ALL" : status;

  const filtered = useMemo(() => {
    const q = search.trim();
    return rooms.filter(
      (r) => (!q || r.room_number.includes(q)) && (floor === "ALL" || r.floor === floor) && (block === "ALL" || r.block === block) && matchesRoomFilter(r, shownStatus, stats.get(r.id))
    );
  }, [rooms, search, floor, block, shownStatus, stats]);

  const selecting = Boolean(selection?.active);
  const allShownPicked = selecting && filtered.length > 0 && filtered.every((r) => selection!.picked.has(r.id));

  const select = selection &&
    (selecting ? (
      <>
        <Button variant="outline" size="sm" disabled={!filtered.length} onClick={() => selection.toggleAll(filtered)}>
          {allShownPicked ? "Tout désélectionner" : `Tout sélectionner (${filtered.length})`}
        </Button>
        <Button variant="secondary" size="sm" onClick={() => selection.setActive(false)}>
          Terminé
        </Button>
      </>
    ) : (
      <Button variant="ghost" size="sm" onClick={() => selection.setActive(true)}>
        Sélectionner
      </Button>
    ));
  const pressed = (room: HotelRoom) => (selecting ? selection!.picked.has(room.id) : undefined);

  const todo = shownStatus === "ATTENTION" || shownStatus === "DIRTY" || shownStatus === "OUT_OF_SERVICE";
  const out = todo ? filtered.filter(isOutOfService) : [];
  const inService = todo ? filtered.filter((r) => !isOutOfService(r)) : [];
  const withProblem = inService.filter((r) => openByRoom.has(r.id));
  const toClean = inService.filter((r) => !openByRoom.has(r.id));

  return (
    <PageStack>
      <div className="flex flex-col gap-3">
        <TabBar
          label="Chambres"
          value={TAB_IDS.includes(shownStatus) ? shownStatus : undefined}
          onChange={(id) => setFilters({ status: id, q: "" })}
          tabs={[
            { id: "ATTENTION", label: "À traiter", badge: attention },
            { id: "VACANT_CLEAN", label: "Prêtes", count: counts.vacantClean },
            { id: "OCCUPIED", label: "Occupées", count: counts.occupied },
            { id: "ALL", label: "Toutes" },
          ]}
        />
        <SearchAndFilters
          active={[floor !== "ALL", block !== "ALL", !TAB_IDS.includes(status)].filter(Boolean).length}
          search={<SearchInput label="Rechercher une chambre" placeholder="Numéro de chambre" value={search} onChange={setSearch} />}
        >
          <SelectField label="Étage" value={floor} onChange={setFloor} options={floorOptions} />
          <SelectField label="Bloc" value={block} onChange={setBlock} options={blockOptions} />
          <SelectField<RoomFilter> label="État" value={status} onChange={setStatus} options={STATUS_OPTIONS} />
        </SearchAndFilters>
      </div>

      {todo && filtered.length === 0 && <EmptyState title="Rien à traiter" description="Aucune chambre à nettoyer, aucun problème ouvert." />}
      {out.length > 0 && (
        <Section title="Hors service" count={out.length} action={select}>
          <CardGrid>
            {out.map((room) => (
              <Card key={room.id} label={`Chambre ${room.room_number}, hors service`} onClick={() => onSelectRoom(room)} pressed={pressed(room)}>
                <span className="flex items-center justify-between gap-2">
                  <span className="text-3xl font-semibold leading-none tabular-nums tracking-tight">{room.room_number}</span>
                  <ToneBadge tone="danger">Hors service</ToneBadge>
                </span>
                <span className="mt-2 block font-medium">{room.out_of_service_reason}</span>
              </Card>
            ))}
          </CardGrid>
        </Section>
      )}
      {withProblem.length > 0 && (
        <Section title="Problème ouvert" count={withProblem.length} action={out.length === 0 && select}>
          <CardGrid>
            {withProblem.map((room) => {
              const open = openByRoom.get(room.id)!;
              return (
                <Card key={room.id} label={`Chambre ${room.room_number}, ${plural(open.length, "problème ouvert", "problèmes ouverts")}`} onClick={() => onSelectRoom(room)} pressed={pressed(room)}>
                  <span className="flex items-center justify-between gap-2">
                    <span className="text-3xl font-semibold leading-none tabular-nums tracking-tight">{room.room_number}</span>
                    <span className="flex flex-wrap justify-end gap-1.5">
                      {room.cleaning_status !== "CLEAN" && <ToneBadge tone={CLEANING_TONE[room.cleaning_status]}>{CLEANING_LABEL[room.cleaning_status]}</ToneBadge>}
                      <ToneBadge tone={stats.get(room.id)?.urgent ? "danger" : "warning"}>{plural(open.length, "problème")}</ToneBadge>
                    </span>
                  </span>
                  <span className="mt-2 block font-medium">{problems.label(open[0])}</span>
                  {open.length > 1 && <span className="mt-0.5 block text-sm text-fg-muted">+ {plural(open.length - 1, "autre")}</span>}
                </Card>
              );
            })}
          </CardGrid>
        </Section>
      )}
      {toClean.length > 0 && (
        <Section title="À nettoyer" count={toClean.length} action={out.length + withProblem.length === 0 && select}>
          <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
            {toClean.map((room) => (
              <li key={room.id}>
                <button
                  type="button"
                  onClick={() => onSelectRoom(room)}
                  aria-pressed={pressed(room)}
                  aria-label={`Chambre ${room.room_number}, à nettoyer, ${floorLabel(room.floor)}`}
                  className={cn("focus-ring w-full rounded-xl border bg-surface px-3.5 py-2.5 text-left shadow-card transition-colors hover:bg-surface-hover", pressed(room) ? "border-brand ring-1 ring-brand" : "border-border")}
                >
                  <span className="block text-xl font-semibold tabular-nums tracking-tight">{room.room_number}</span>
                  <span className="block truncate text-sm text-fg-muted">{floorLabel(room.floor)}</span>
                </button>
              </li>
            ))}
          </ul>
        </Section>
      )}
      {!todo && (
        <Section title={STATUS_OPTIONS.find((o) => o.value === shownStatus)?.label ?? "Chambres"} count={filtered.length} action={select}>
          <RoomGrid rooms={filtered} tickets={tickets} onSelect={onSelectRoom} picked={selecting ? selection!.picked : undefined} />
        </Section>
      )}
      {selecting && selection!.bar}
    </PageStack>
  );
});
