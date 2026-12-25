"use client";

import { useBlocks, useProblems } from "@/components/app/HotelLists";
import { memo, useMemo, useState } from "react";
import { useUrlFilters } from "@/hooks/useUrlFilters";
import type { HotelRoom, Reclamation } from "@/utils/roomsData";
import { Card, CardGrid, Figure, Figures, Section, ShowMore } from "@/components/features/PageParts";
import { SearchAndFilters, SearchInput, SelectField } from "@/components/features/Filters";
import { ToneBadge } from "@/components/features/StatusBadges";
import { blockOptions, floorOptions as floorOptionsFor, roomHeadline, roomLocation, ticketStatsByRoom } from "@/lib/rooms";
import { formatDuration } from "@/lib/analytics";
import { plural } from "@/lib/format";
import { computeAllRoomsAnalytics, type RoomAnalyticsSummary } from "@/utils/roomAnalytics";

const ANALYTICS_FILTERS = { q: "", floor: "ALL", block: "ALL", sort: "MOST_TICKETS" };

/** Cards shown at first, and added by « Afficher plus ». */
const PAGE = 12;

type AnalyticsSort = "MOST_TICKETS" | "OPEN_TICKETS" | "RUSH_HOUR" | "ROOM_NUMBER";

const SORT_OPTIONS = [
  { value: "MOST_TICKETS", label: "Plus de requêtes" },
  { value: "OPEN_TICKETS", label: "Plus de requêtes ouvertes" },
  { value: "RUSH_HOUR", label: "Pic le plus élevé" },
  { value: "ROOM_NUMBER", label: "Numéro de chambre" },
] as const satisfies readonly { value: AnalyticsSort; label: string }[];

/**
 * Room trends on /analytics: peak hours and repeated problems per room, over the
 * requests it is given (the page passes the chosen period). Computed only while
 * `active`; filters persist in the address.
 */
export const AnalyticsView = memo(function AnalyticsView({
  active,
  rooms,
  tickets,
  onOpenRoom,
}: {
  active: boolean;
  rooms: HotelRoom[];
  tickets: Reclamation[];
  onOpenRoom: (room: HotelRoom) => void;
}) {
  // In the URL (/analytics?q=…&floor=…&block=…&sort=…): kept on refresh, Back and shared links.
  const [filters, setFilters] = useUrlFilters(ANALYTICS_FILTERS);
  const search = filters.q;
  const setSearch = (q: string) => setFilters({ q });
  const floor: number | "ALL" = filters.floor === "ALL" ? "ALL" : Number(filters.floor);
  const setFloor = (value: number | "ALL") => setFilters({ floor: String(value) });
  const block = filters.block;
  const setBlock = (value: string) => setFilters({ block: value });
  const sort = filters.sort as AnalyticsSort;
  const setSort = (value: AnalyticsSort) => setFilters({ sort: value });

  const analytics = useMemo(() => (active ? computeAllRoomsAnalytics(rooms, tickets) : null), [active, rooms, tickets]);
  const roomStats = useMemo(() => ticketStatsByRoom(tickets), [tickets]);
  const floorOptions = useMemo(() => floorOptionsFor(rooms), [rooms]);
  const blockList = useBlocks();
  const blockOptionsList = useMemo(() => blockOptions(rooms, blockList.label, blockList.order), [rooms, blockList]);

  const listed = useMemo(() => {
    if (!analytics) return [];
    return rooms
      .filter((r) => (analytics.get(r.id)?.totalTickets ?? 0) > 0)
      .filter((r) => !search || r.room_number.includes(search.trim()))
      .filter((r) => floor === "ALL" || r.floor === floor)
      .filter((r) => block === "ALL" || r.block === block)
      .sort((a, b) => {
        const A = analytics.get(a.id)!;
        const B = analytics.get(b.id)!;
        if (sort === "MOST_TICKETS") return B.totalTickets - A.totalTickets;
        if (sort === "OPEN_TICKETS") return B.openTickets - A.openTickets;
        if (sort === "RUSH_HOUR") return (B.rushHour?.count ?? 0) - (A.rushHour?.count ?? 0);
        return a.room_number.localeCompare(b.room_number, undefined, { numeric: true });
      });
  }, [analytics, rooms, search, floor, block, sort]);

  const summary = useMemo(() => {
    if (!analytics) return null;
    let withIssues = 0;
    let withRush = 0;
    let repeated = 0;
    let top: { room: string; count: number } | null = null;
    analytics.forEach((s) => {
      if (s.totalTickets > 0) {
        withIssues++;
        if (s.totalTickets >= 2) repeated++;
        if (!top || s.totalTickets > top.count) top = { room: s.roomNumber, count: s.totalTickets };
      }
      if (s.rushHour) withRush++;
    });
    return { withIssues, withRush, repeated, top: top as { room: string; count: number } | null };
  }, [analytics]);

  const [limit, setLimit] = useState(PAGE);

  if (!analytics || !summary) return null;

  return (
    <>
      <Figures>
        <Figure value={summary.withIssues} label="Avec requêtes" hint={`sur ${plural(rooms.length, "chambre")}`} />
        <Figure value={summary.repeated} label="2 requêtes ou plus" />
        <Figure value={summary.withRush} label="Avec heure de pointe" />
        <Figure value={summary.top ? summary.top.room : "–"} label="La plus signalée" tone={summary.top ? "warning" : "neutral"} hint={summary.top && plural(summary.top.count, "requête")} />
      </Figures>

      <Section title="Chambres" count={listed.length}>
        <SearchAndFilters
          className="mb-3"
          active={(floor === "ALL" ? 0 : 1) + (block === "ALL" ? 0 : 1) + (sort === "MOST_TICKETS" ? 0 : 1)}
          search={<SearchInput label="Rechercher une chambre" placeholder="Numéro de chambre" value={search} onChange={setSearch} />}
        >
          <SelectField label="Étage" value={floor} onChange={setFloor} options={floorOptions} />
          <SelectField label="Bloc" value={block} onChange={setBlock} options={blockOptionsList} />
          <SelectField label="Trier" value={sort} onChange={setSort} options={SORT_OPTIONS} />
        </SearchAndFilters>

        {listed.length === 0 ? (
          <p className="text-sm text-fg-muted">Aucune chambre à afficher.</p>
        ) : (
          <>
            <CardGrid>
              {listed.slice(0, limit).map((room) => (
                <RoomPatternCard key={room.id} room={room} stats={analytics.get(room.id)!} headline={roomHeadline(room, roomStats.get(room.id))} onOpen={onOpenRoom} />
              ))}
            </CardGrid>
            <ShowMore left={listed.length - limit} onClick={() => setLimit((n) => n + PAGE)} />
          </>
        )}
      </Section>
    </>
  );
});

const RoomPatternCard = memo(function RoomPatternCard({
  room,
  stats: s,
  headline,
  onOpen,
}: {
  room: HotelRoom;
  stats: RoomAnalyticsSummary;
  headline: ReturnType<typeof roomHeadline>;
  onOpen: (room: HotelRoom) => void;
}) {
  const blockList = useBlocks();
  const top = s.topProblems[0];
  const problems = useProblems();
  return (
    <Card onClick={() => onOpen(room)}>
      <span className="flex items-center justify-between gap-2">
        <span className="text-2xl font-semibold leading-none tabular-nums tracking-tight">{room.room_number}</span>
        <ToneBadge tone={headline.tone}>{headline.label}</ToneBadge>
      </span>
      <span className="mt-2 block font-medium">
        {plural(s.totalTickets, "requête")}
        {s.openTickets > 0 && `, ${plural(s.openTickets, "ouverte")}`}
      </span>
      {top && (
        <span className="mt-0.5 block text-sm text-fg-muted">
          {problems.label(top)} ({top.count}×)
        </span>
      )}
      <span className="mt-0.5 block text-sm text-fg-muted">{[roomLocation(room, blockList.label), s.avgResolutionMinutes !== null && `résolue en ${formatDuration(s.avgResolutionMinutes)}`].filter(Boolean).join(" · ")}</span>
    </Card>
  );
});
