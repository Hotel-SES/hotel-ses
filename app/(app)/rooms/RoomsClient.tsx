"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import type { HotelRoom, Reclamation } from "@/utils/roomsData";
import { RoomsView } from "@/components/features/views/RoomsView";
import { useRights } from "@/components/app/RightsProvider";
import { Button } from "@/components/ui/button";
import { SelectionBar } from "@/components/ui/selection-bar";
import { setRoomsCleaning, undoRoomsCleaning } from "@/app/bulk-actions";
import { useActions, useSyncedState } from "@/hooks/useActions";
import { can } from "@/lib/permissions";
import { CLEANING_LABEL, skippedRoomsNote } from "@/lib/rooms";
import { ROOMS_BULK_MAX } from "@/lib/tickets";
import { plural } from "@/lib/format";

type Cleaning = HotelRoom["cleaning_status"];

/**
 * The room plan; a room opens at /rooms/<number> (a modal over the plan). Whoever may
 * change the cleaning state (rooms.cleaning) can also select rooms and set it for all
 * of them at once, with « Annuler » (app/bulk-actions.ts, at most ROOMS_BULK_MAX rooms).
 */
export function RoomsClient({ rooms, tickets }: { rooms: HotelRoom[]; tickets: Reclamation[] }) {
  const router = useRouter();
  const rights = useRights();
  const { run, refused, flash, isPending } = useActions();
  // the plan as shown: a cleaning change shows at once, the next server data replaces it
  const [shownRooms, setShownRooms] = useSyncedState(rooms);
  const [selecting, setSelecting] = useState(false);
  const [picked, setPicked] = useState<ReadonlySet<number>>(new Set());

  const open = useCallback((room: HotelRoom) => router.push(`/rooms/${room.room_number}`, { scroll: false }), [router]);
  const toggle = useCallback(
    (room: HotelRoom) =>
      setPicked((prev) => {
        const next = new Set(prev);
        if (!next.delete(room.id)) next.add(room.id);
        return next;
      }),
    []
  );
  const toggleAll = (shown: readonly HotelRoom[]) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (shown.every((r) => prev.has(r.id))) for (const r of shown) next.delete(r.id);
      else for (const r of shown) next.add(r.id);
      return next;
    });
  const setActive = (on: boolean) => {
    setSelecting(on);
    if (!on) setPicked(new Set());
  };

  // rooms that left the plan (refresh) are not counted or sent
  const chosen = rooms.filter((r) => picked.has(r.id));
  const tooMany = chosen.length > ROOMS_BULK_MAX;

  const setCleaning = (status: Cleaning) =>
    run(async () => {
      const previous = shownRooms;
      setShownRooms((prev) => prev.map((r) => (picked.has(r.id) ? { ...r, cleaning_status: status } : r)));
      // only rooms still in the state shown change (lib/server/clash.ts)
      const res = await setRoomsCleaning(chosen.map((r) => ({ id: r.id, cleaning_status: r.cleaning_status })), status);
      if (!res.success) {
        setShownRooms(previous);
        return refused(res, res.error || "Impossible de mettre à jour ces chambres.");
      }
      setPicked(new Set());
      const before = res.data.before;
      const count = chosen.length - res.data.skipped;
      if (res.data.skipped) router.refresh(); // show what those rooms are now
      flash(
        "success",
        `${plural(count, "chambre")} : ${CLEANING_LABEL[status].toLowerCase()}. ${skippedRoomsNote(res.data.skipped)}`.trim(),
        before.length
          ? {
              label: "Annuler",
              onClick: () =>
                run(async () => {
                  const was = new Map(before.map((b) => [b.id, b.cleaning_status]));
                  setShownRooms((prev) => prev.map((r) => (was.has(r.id) ? { ...r, cleaning_status: was.get(r.id)! } : r)));
                  const undone = await undoRoomsCleaning(before, status);
                  if (!undone.success) return refused(undone, undone.error || "Impossible d’annuler.");
                  if (undone.data.skipped) router.refresh();
                  const back = before.length - undone.data.skipped;
                  flash("success", `Annulé : ${plural(back, "chambre")} ${back > 1 ? "sont revenues" : "est revenue"} à leur état d’avant. ${skippedRoomsNote(undone.data.skipped)}`.trim());
                }),
            }
          : undefined
      );
    });

  const selection = can(rights, "rooms.cleaning")
    ? {
        active: selecting,
        picked,
        setActive,
        toggleAll,
        bar: (
          <SelectionBar count={chosen.length} noun={["chambre", "chambres"]} onClear={() => setPicked(new Set())}>
            {tooMany ? (
              <p className="text-sm text-warning">{`${ROOMS_BULK_MAX} chambres au plus à la fois.`}</p>
            ) : (
              (["DIRTY", "CLEANING", "INSPECTING", "CLEAN"] as const).map((status) => (
                <Button key={status} size="sm" variant={status === "CLEAN" ? "primary" : "secondary"} disabled={isPending} onClick={() => setCleaning(status)}>
                  {CLEANING_LABEL[status]}
                </Button>
              ))
            )}
          </SelectionBar>
        ),
      }
    : undefined;

  return <RoomsView rooms={shownRooms} tickets={tickets} onSelectRoom={selecting ? toggle : open} selection={selection} />;
}
