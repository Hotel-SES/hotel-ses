"use client";

import { useEffect, useMemo, useState } from "react";
import { setRoomTypes } from "@/app/admin-actions";
import { useRoomLayout } from "@/components/app/HotelLists";
import { PageStack } from "@/components/features/Panel";
import { Select } from "@/components/features/Forms";
import { Button } from "@/components/ui/button";
import { TabBar } from "@/components/ui/tab-bar";
import { useActions } from "@/hooks/useActions";
import { plural } from "@/lib/format";
import { ROOM_TYPES, ROOM_TYPE_ORDER, type RoomType } from "@/lib/room-types";
import { floorLabel, floorOptions, roomLayout } from "@/lib/rooms";
import { cn } from "@/lib/utils";
import type { HotelRoom } from "@/utils/roomsData";

const LOOK: Record<RoomType | "NONE", string> = {
  DOUBLE: "border-border-strong bg-surface text-fg",
  TRIPLE: "border-info/60 bg-info-subtle text-info",
  QUADRUPLE: "border-brand bg-brand text-brand-foreground",
  NONE: "border-dashed border-border-strong bg-surface text-fg-muted",
};

const TABS = ROOM_TYPE_ORDER.map((id) => ({ id, label: ROOM_TYPES[id].label }));

export function RoomTypesView({ rooms }: { rooms: readonly HotelRoom[] }) {
  const { run, refused, flash, isPending } = useActions();
  const layout = useRoomLayout();
  const [type, setType] = useState<RoomType>("DOUBLE");
  const [changes, setChanges] = useState<ReadonlyMap<number, RoomType | null>>(new Map());
  const floors = useMemo(() => floorOptions(rooms).filter((o) => o.value !== "ALL").map((o) => ({ value: String(o.value), label: o.label })), [rooms]);
  const [floor, setFloor] = useState(floors[0]?.value ?? "");
  const shown = useMemo(() => roomLayout(rooms.filter((r) => String(r.floor) === floor), layout), [rooms, floor, layout]);
  const typeOf = (room: HotelRoom) => (changes.has(room.id) ? changes.get(room.id)! : (room.room_type ?? null));
  const typed = rooms.filter((r) => typeOf(r)).length;

  const set = (list: readonly HotelRoom[], to: RoomType | null) =>
    setChanges((before) => {
      const next = new Map(before);
      for (const room of list) {
        if ((room.room_type ?? null) === to) next.delete(room.id);
        else next.set(room.id, to);
      }
      return next;
    });

  const save = () =>
    run(async () => {
      const res = await setRoomTypes([...changes].map(([id, to]) => ({ id, type: to })));
      if (!res.success) return refused(res, res.error || "Les types n’ont pas été enregistrés.");
      flash("success", `${plural(changes.size, "chambre")} : type enregistré.`);
      setChanges(new Map());
    });

  useEffect(() => {
    if (!changes.size) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [changes]);

  if (!rooms.length) return <p className="text-sm text-fg-muted">Ajoutez d’abord des chambres dans l’onglet Chambres.</p>;

  return (
    <PageStack className={cn(changes.size > 0 && "pb-20")}>
      <div>
        <p className="text-base font-semibold tabular-nums tracking-tight">
          {typed} chambres sur {rooms.length} ont leur type
        </p>
        <p className="text-sm text-fg-muted">Choisissez un type, puis touchez les chambres ou remplissez tout un côté. Toucher une seconde fois retire le type.</p>
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <TabBar<RoomType> label="Type à donner" tabs={TABS} value={type} onChange={setType} className="sm:w-96" />
        <div className="sm:w-48">
          <Select aria-label="Étage" value={floor} options={floors} onChange={setFloor} />
        </div>
      </div>
      {shown.flatMap((f) =>
        f.blocks.map((block) => (
          <section key={`${f.floor}-${block.block}`} aria-label={`${floorLabel(f.floor)}, ${block.label}`} className="flex flex-col gap-4">
            <h3 className="text-sm font-semibold">
              {floorLabel(f.floor)}, {block.label}
            </h3>
            {block.sides.map((side) => {
              const all = side.rooms.every((r) => typeOf(r) === type);
              return (
                <div key={side.side}>
                  <div className="mb-1 flex min-h-11 items-center justify-between gap-3">
                    <span className="text-sm text-fg-secondary">{side.label}</span>
                    <Button variant="ghost" size="touch" disabled={isPending || all} onClick={() => set(side.rooms, type)} aria-label={`Tout en ${ROOM_TYPES[type].label.toLowerCase()} : ${block.label}, ${side.label}`}>
                      Tout en {ROOM_TYPES[type].label.toLowerCase()}
                    </Button>
                  </div>
                  <ul className="grid grid-cols-[repeat(auto-fill,minmax(4rem,1fr))] gap-2">
                    {side.rooms.map((room) => {
                      const now = typeOf(room);
                      return (
                        <li key={room.id}>
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => set([room], now === type ? null : type)}
                            aria-label={`Chambre ${room.room_number}, ${now ? ROOM_TYPES[now].label.toLowerCase() : "sans type"}`}
                            className={cn("focus-ring flex min-h-12 w-full flex-col items-center justify-center rounded-lg border py-1", LOOK[now ?? "NONE"])}
                          >
                            <span className="text-sm font-semibold leading-tight tabular-nums">{room.room_number}</span>
                            <span className="text-xs leading-tight">{now ? ROOM_TYPES[now].letter : "?"}</span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
          </section>
        ))
      )}
      {changes.size > 0 && (
        <div data-save-bar className="fixed inset-x-0 bottom-[calc(4rem+var(--safe-bottom))] z-20 border-t border-border bg-bg px-page py-3 md:sticky md:bottom-0 md:inset-x-auto md:px-0">
          <div className="flex justify-end gap-2">
            <Button variant="outline" size="lg" className="justify-center text-sm" disabled={isPending} onClick={() => setChanges(new Map())}>
              Annuler
            </Button>
            <Button size="lg" className="flex-1 justify-center text-sm md:flex-none" isLoading={isPending} loadingText="Enregistrement" onClick={save}>
              Enregistrer {plural(changes.size, "chambre")}
            </Button>
          </div>
        </div>
      )}
    </PageStack>
  );
}
