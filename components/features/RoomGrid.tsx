"use client";

import { useBlocks, useRoomLayout } from "@/components/app/HotelLists";
import { memo, useMemo } from "react";
import { BedDouble, Check } from "lucide-react";
import type { HotelRoom, Reclamation } from "@/utils/roomsData";
import { roomHeadline, roomLayout, ticketStatsByRoom, type RoomBlock, type RoomTicketStats, type Tone, floorLabel } from "@/lib/rooms";
import { plural } from "@/lib/format";
import { cn } from "@/lib/utils";
import { EmptyState } from "./Panel";

const DOT: Record<Tone, string> = {
  neutral: "bg-fg-subtle",
  info: "bg-fg-muted",
  special: "bg-special",
  success: "bg-success",
  warning: "bg-warning",
  danger: "bg-danger",
};

const LEGEND: { tone: Tone; label: string }[] = [
  { tone: "success", label: "Prête" },
  { tone: "info", label: "Occupée" },
  { tone: "warning", label: "Problème ouvert / en nettoyage" },
  { tone: "danger", label: "Urgente / à nettoyer" },
  { tone: "special", label: "Hors service" },
];

/**
 * Room plan shared by every portal, laid out as the hotel is built: each floor shows
 * its blocks side by side (stacked on narrow screens), and each block its two corridor
 * sides (even numbers left, odd right) in number order. Off-screen floors use
 * content-visibility, so they cost nothing to render.
 *
 * With `picked` the plan is in select mode: a tap ticks or unticks a room (onSelect),
 * and each tile shows a tick box in place of its state dot.
 */
export const RoomGrid = memo(function RoomGrid({
  rooms,
  tickets,
  onSelect,
  picked,
}: {
  rooms: readonly HotelRoom[];
  tickets: readonly Reclamation[];
  onSelect: (room: HotelRoom) => void;
  /** Select mode: the ticked rooms' ids. */
  picked?: ReadonlySet<number>;
}) {
  const stats = useMemo(() => ticketStatsByRoom(tickets), [tickets]);
  const layout = useRoomLayout();
  const floors = useMemo(() => roomLayout(rooms, layout), [rooms, layout]);

  if (rooms.length === 0) {
    return <EmptyState icon={<BedDouble />} title="Aucune chambre ne correspond" description="Essayez un autre étage, un autre bloc ou une autre recherche." />;
  }

  return (
    <div className="flex flex-col gap-6">
      <ul className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs text-fg-muted" aria-label="Légende">
        {LEGEND.map((l) => (
          <li key={l.tone} className="inline-flex items-center gap-1.5">
            <span className={cn("size-2 rounded-full", DOT[l.tone])} aria-hidden />
            {l.label}
          </li>
        ))}
      </ul>
      {floors.map((f) => (
        <section key={f.floor} className="[contain-intrinsic-size:auto_640px] [content-visibility:auto]" aria-label={floorLabel(f.floor)}>
          <h3 className="mb-3 flex items-baseline gap-2 text-sm font-semibold">
            {floorLabel(f.floor)}
            <span className="text-xs font-normal text-fg-muted">{plural(f.rooms.length, "chambre")}</span>
          </h3>
          {/* one block fills the row; two sit side by side once each has 28rem (laptop widths) */}
          <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,28rem),1fr))] gap-3">
            {f.blocks.map((b) => (
              <BlockCard key={b.block} block={b} stats={stats} onSelect={onSelect} picked={picked} />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
});

const BlockCard = memo(function BlockCard({
  block,
  stats,
  onSelect,
  picked,
}: {
  block: RoomBlock;
  stats: Map<number, RoomTicketStats>;
  onSelect: (room: HotelRoom) => void;
  picked?: ReadonlySet<number>;
}) {
  const attention = block.rooms.filter((r) => {
    const tone = roomHeadline(r, stats.get(r.id)).tone;
    return tone === "danger" || tone === "warning" || tone === "special";
  }).length;
  return (
    <div className="min-w-0 rounded-xl border border-border bg-surface-raised p-3 md:p-4" aria-label={block.label} role="group">
      <div className="mb-3 flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
        <h4 className="text-sm font-semibold">{block.label}</h4>
        <p className="text-xs text-fg-muted">
          {plural(block.rooms.length, "chambre")}
          {attention > 0 && <span className="text-warning"> · {attention} à traiter</span>}
        </p>
      </div>
      {block.sides.map((side, i) => (
        <div key={side.side}>
          {i > 0 && (
            <div className="my-3 flex items-center gap-2 text-xs uppercase tracking-wider text-fg-subtle" aria-hidden>
              <span className="h-px flex-1 bg-border" />
              Couloir
              <span className="h-px flex-1 bg-border" />
            </div>
          )}
          <p className="mb-2 flex flex-wrap items-baseline gap-x-2 text-xs text-fg-muted">
            <span className="font-medium text-fg-secondary">{side.label}</span>
            <span className="tabular-nums">
              {side.from} – {side.to}
            </span>
            <span>· {plural(side.rooms.length, "chambre")}</span>
          </p>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(5.25rem,1fr))] gap-1.5" aria-label={`${block.label}, ${side.label}`}>
            {side.rooms.map((room) => (
              <li key={room.id}>
                <RoomTile room={room} stats={stats.get(room.id)} onSelect={onSelect} picked={picked ? picked.has(room.id) : undefined} />
              </li>
            ))}
          </ul>
        </div>
      ))}
    </div>
  );
});

const RoomTile = memo(function RoomTile({
  room,
  stats,
  onSelect,
  picked,
}: {
  room: HotelRoom;
  stats?: RoomTicketStats;
  onSelect: (room: HotelRoom) => void;
  /** Select mode only: whether this room is ticked. */
  picked?: boolean;
}) {
  const blocks = useBlocks();
  const head = roomHeadline(room, stats);
  const selecting = picked !== undefined;
  return (
    <button
      type="button"
      onClick={() => onSelect(room)}
      aria-pressed={selecting ? picked : undefined}
      className={cn(
        "focus-ring group flex h-full w-full flex-col gap-1 rounded-lg border bg-surface px-2.5 py-2 text-left transition-colors hover:bg-surface-hover",
        picked
          ? "border-brand bg-brand-subtle ring-1 ring-brand"
          : head.tone === "danger"
            ? "border-danger/50"
            : head.tone === "warning"
              ? "border-warning/40"
              : "border-border hover:border-border-hover"
      )}
      aria-label={`Chambre ${room.room_number}, ${head.label}, ${room.is_occupied ? "occupée" : "libre"}, ${blocks.label(room.block)}`}
    >
      <span className="flex items-center justify-between gap-2">
        <span className="text-base font-semibold tabular-nums tracking-tight">{room.room_number}</span>
        {selecting ? (
          <span
            className={cn("grid size-4 shrink-0 place-items-center rounded-[5px] border", picked ? "border-brand bg-brand text-brand-foreground" : "border-border-hover bg-surface")}
            aria-hidden
          >
            {picked && <Check className="size-3" strokeWidth={3} />}
          </span>
        ) : (
          <span className={cn("size-2 shrink-0 rounded-full", DOT[head.tone])} aria-hidden />
        )}
      </span>
      <span className="line-clamp-2 text-xs leading-snug text-fg-muted">{head.label}</span>
    </button>
  );
});
