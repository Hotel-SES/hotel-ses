"use client";

import { memo, useMemo, useState } from "react";
import { useUrlFilters } from "@/hooks/useUrlFilters";
import { ListPlus, Pencil, Plus, Trash2 } from "lucide-react";
import type { HotelRoom } from "@/utils/roomsData";
import { ResponsiveSheet } from "@/components/app/ResponsiveSheet";
import { useBlocks, useHotel } from "@/components/app/HotelLists";
import { Button } from "@/components/ui/button";
import { OriginDropdown } from "@/components/ui/origin-dropdown";
import { Switch } from "@/components/ui/switch";
import { SearchAndFilters, SearchInput, SelectField } from "@/components/features/Filters";
import { Line, Lines, MenuItem, Section, ShowMore } from "@/components/features/PageParts";
import { blockOptions, floorOptions, roomLocation } from "@/lib/rooms";

/** Rooms shown at first, and added by « Afficher plus ». */
const PAGE = 40;

/** In the URL (/admin/config?tab=rooms&q=…&floor=…&block=…): kept on refresh, Back and shared links. */
const INVENTORY_FILTERS = { q: "", floor: "ALL", block: "ALL" };

/** Administration: the room inventory (add one or a series, renumber, move, delete) and how the plan draws corridors. */
export const RoomInventoryView = memo(function RoomInventoryView({
  rooms,
  pending,
  onAdd,
  onAddRange,
  onEdit,
  onRemove,
  onSidesByParity,
}: {
  rooms: readonly HotelRoom[];
  pending: boolean;
  onAdd: () => void;
  onAddRange: () => void;
  onSidesByParity: (on: boolean) => void;
  onEdit: (room: HotelRoom) => void;
  onRemove: (room: HotelRoom) => void;
}) {
  const [filters, setFilters] = useUrlFilters(INVENTORY_FILTERS);
  const search = filters.q;
  const setSearch = (q: string) => setFilters({ q });
  const floor: number | "ALL" = filters.floor === "ALL" ? "ALL" : Number(filters.floor);
  const setFloor = (value: number | "ALL") => setFilters({ floor: String(value) });
  const block = filters.block;
  const setBlock = (value: string) => setFilters({ block: value });
  const floors = useMemo(() => floorOptions(rooms), [rooms]);
  const blockList = useBlocks();
  const byParity = useHotel().room_sides_by_parity;
  const blocks = useMemo(() => blockOptions(rooms, blockList.label, blockList.order), [rooms, blockList]);
  const rows = useMemo(
    () => rooms.filter((r) => (!search.trim() || r.room_number.includes(search.trim())) && (floor === "ALL" || r.floor === floor) && (block === "ALL" || r.block === block)).sort((a, b) => a.room_number.localeCompare(b.room_number, undefined, { numeric: true })),
    [rooms, search, floor, block]
  );

  const [limit, setLimit] = useState(PAGE);
  const [openId, setOpenId] = useState<number | null>(null);
  const opened = rooms.find((r) => r.id === openId);
  const act = (action: (room: HotelRoom) => void) => () => {
    if (!opened) return;
    setOpenId(null);
    action(opened);
  };

  return (
    <>
      <Section
        title="Chambres"
        count={rows.length}
        action={
          <OriginDropdown
            align="end"
            panelLabel="Ajouter"
            panelClassName="p-1.5"
            trigger={({ open, toggle, panelId }) => (
              <Button variant="outline" size="touch" onClick={toggle} aria-haspopup="menu" aria-expanded={open} aria-controls={panelId} leftIcon={<Plus className="size-4" aria-hidden />}>
                Ajouter
              </Button>
            )}
          >
            {({ close }) => (
              <>
                <MenuItem icon={<Plus className="size-4" aria-hidden />} onClick={() => (close(), onAdd())}>
                  Une chambre
                </MenuItem>
                <MenuItem icon={<ListPlus className="size-4" aria-hidden />} onClick={() => (close(), onAddRange())}>
                  Une série
                </MenuItem>
              </>
            )}
          </OriginDropdown>
        }
      >
        <SearchAndFilters
          active={(floor === "ALL" ? 0 : 1) + (block === "ALL" ? 0 : 1)}
          search={<SearchInput label="Rechercher une chambre" placeholder="Numéro de chambre" value={search} onChange={setSearch} />}
        >
          <SelectField label="Étage" value={floor} onChange={setFloor} options={floors} />
          <SelectField label="Bloc" value={block} onChange={setBlock} options={blocks} />
        </SearchAndFilters>
        {rows.length ? (
          <>
            <Lines className="mt-2 lg:grid lg:grid-cols-2 lg:gap-x-8">
              {rows.slice(0, limit).map((r) => (
                <Line key={r.id} title={`Chambre ${r.room_number}`} detail={roomLocation(r, blockList.label)} onClick={() => setOpenId(r.id)} chevron />
              ))}
            </Lines>
            <ShowMore left={rows.length - limit} onClick={() => setLimit((n) => n + PAGE)} />
          </>
        ) : (
          <p className="mt-4 text-sm text-fg-muted">Aucune chambre à afficher.</p>
        )}
      </Section>

      <Section title="Plan des couloirs">
        <label className="flex min-h-14 items-center justify-between gap-3 text-sm font-medium">
          Impairs d’un côté, pairs de l’autre
          <Switch checked={byParity} onCheckedChange={onSidesByParity} disabled={pending} />
        </label>
      </Section>

      <ResponsiveSheet open={opened !== undefined} onOpenChange={(open) => !open && setOpenId(null)} title={opened ? `Chambre ${opened.room_number}` : ""} description={opened && roomLocation(opened, blockList.label)}>
        <div className="flex flex-col gap-2">
          <Button variant="outline" size="lg" className="w-full justify-center" disabled={pending} onClick={act(onEdit)} leftIcon={<Pencil className="size-4" aria-hidden />}>
            Modifier
          </Button>
          <Button variant="ghost" size="lg" className="w-full justify-center" disabled={pending} onClick={act(onRemove)} leftIcon={<Trash2 className="size-4 text-danger" aria-hidden />}>
            Supprimer
          </Button>
        </div>
      </ResponsiveSheet>
    </>
  );
});
