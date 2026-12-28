"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import type { HotelRoom, Reclamation } from "@/utils/roomsData";
import { RoomsView } from "@/components/features/views/RoomsView";
import { useRights } from "@/components/app/RightsProvider";
import { Button } from "@/components/ui/button";
import { SelectionBar } from "@/components/ui/selection-bar";
import { setRoomsCleaning, undoRoomsCleaning } from "@/app/bulk-actions";
import { useActions } from "@/hooks/useActions";
import { can } from "@/lib/permissions";
import { CLEANING_LABEL, skippedRoomsNote } from "@/lib/rooms";
import { ROOMS_BULK_MAX } from "@/lib/tickets";
import { plural } from "@/lib/format";

type Cleaning = HotelRoom["cleaning_status"];

export function RoomsClient({ rooms, tickets }: { rooms: HotelRoom[]; tickets: Reclamation[] }) {
  const router = useRouter();
  const rights = useRights();
  const { run, refused, flash, isPending } = useActions();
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

  const chosen = rooms.filter((r) => picked.has(r.id));
  const tooMany = chosen.length > ROOMS_BULK_MAX;

  const setCleaning = (status: Cleaning) =>
    run(async () => {
      const res = await setRoomsCleaning(chosen.map((r) => ({ id: r.id, cleaning_status: r.cleaning_status })), status);
      if (!res.success) return refused(res, res.error || "Impossible de mettre à jour ces chambres.");
      setPicked(new Set());
      const before = res.data.before;
      const count = chosen.length - res.data.skipped;
      if (res.data.skipped) router.refresh();
      flash(
        "success",
        `${plural(count, "chambre")} : ${CLEANING_LABEL[status].toLowerCase()}. ${skippedRoomsNote(res.data.skipped)}`.trim(),
        before.length
          ? {
              label: "Annuler",
              onClick: () =>
                run(async () => {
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

  return <RoomsView rooms={rooms} tickets={tickets} onSelectRoom={selecting ? toggle : open} selection={selection} />;
}
