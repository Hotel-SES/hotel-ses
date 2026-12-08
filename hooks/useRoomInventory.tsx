"use client";

import { useCallback, useState } from "react";
import { useRouter } from "next/navigation";
import type { HotelRoom } from "@/utils/roomsData";
import { RoomFormSheet, type RoomFormInput } from "@/components/features/admin/RoomFormSheet";
import { RoomRangeSheet, type RoomRangeInput } from "@/components/features/admin/RoomRangeSheet";
import { createRoom, createRoomRange, deleteRoom, setRoomSidesByParity, updateRoom } from "@/app/admin-actions";
import { plural } from "@/lib/format";
import type { ConfirmRequest, PortalRunner } from "./useConfirm";

/** What an edit or a deletion saw of a room: what the inventory shows of it. */
const roomSeen = (room: HotelRoom) => ({ room_number: room.room_number, floor: room.floor, block: room.block });

/**
 * Room inventory for the Administration portal: add one room or a series, edit,
 * delete, and how the plan draws corridors. Rooms come from the server page, so after
 * a change the page data is refreshed: the room plan, counts and every portal see the
 * same inventory. Render `formElement` once.
 */
export function useRoomInventory(p: PortalRunner, ask: (r: ConfirmRequest) => void) {
  const { run, runForResult, refused, flash, isPending } = p;
  const router = useRouter();
  const [form, setForm] = useState<{ open: boolean; room: HotelRoom | null }>({ open: false, room: null });
  const [rangeOpen, setRangeOpen] = useState(false);
  const [rangeKey, setRangeKey] = useState(0);

  const openCreate = useCallback(() => setForm({ open: true, room: null }), []);
  const openEdit = useCallback((room: HotelRoom) => setForm({ open: true, room }), []);
  const setFormOpen = useCallback((open: boolean) => setForm((f) => ({ ...f, open })), []);
  const openRange = useCallback(() => {
    setRangeKey((k) => k + 1);
    setRangeOpen(true);
  }, []);

  const save = (input: RoomFormInput) =>
    runForResult(async () => {
      const room = form.room;
      // an edit says what the list showed of the room: refused if it changed since
      const res = room ? await updateRoom(room.id, input, roomSeen(room)) : await createRoom(input);
      if (res.success) {
        setFormOpen(false);
        router.refresh();
        flash("success", room ? `La chambre ${input.room_number} a été mise à jour.` : `La chambre ${input.room_number} a été ajoutée.`);
      } else {
        // a stale form is closed: the list reloads with the current room
        if ("stale" in res) setFormOpen(false);
        refused(res, res.error || "Impossible d’enregistrer la chambre.");
      }
      return Boolean(res.success);
    });

  const saveRange = (input: RoomRangeInput) =>
    runForResult(async () => {
      const res = await createRoomRange(input);
      if (res.success && res.data) {
        setRangeOpen(false);
        router.refresh();
        const { created, skipped } = res.data;
        flash("success", `${plural(created, "chambre ajoutée", "chambres ajoutées")}${skipped ? ` (${plural(skipped, "numéro déjà pris", "numéros déjà pris")}, inchangés)` : ""}.`);
      } else flash("danger", res.error || "Impossible d’ajouter ces chambres.");
      return Boolean(res.success);
    });

  const setSidesByParity = useCallback(
    (on: boolean) =>
      run(async () => {
        const res = await setRoomSidesByParity(on);
        if (res.success) {
          router.refresh();
          flash("success", on ? "Le plan sépare désormais les impairs et les pairs de chaque couloir." : "Le plan montre désormais chaque couloir sur une seule rangée.");
        } else flash("danger", res.error || "Impossible de changer le plan.");
      }),
    [run, router, flash]
  );

  const askRemove = useCallback(
    (room: HotelRoom) =>
      ask({
        title: "Supprimer la chambre",
        description: `Supprimer la chambre ${room.room_number} du parc ? Refusé si elle a des demandes ou des clients. Cette action est irréversible.`,
        confirmLabel: "Supprimer",
        pendingLabel: "Suppression",
        tone: "danger",
        action: async () => {
          const res = await deleteRoom(room.id, roomSeen(room));
          if (res.success) {
            router.refresh();
            flash("success", `La chambre ${room.room_number} a été supprimée.`);
          } else refused(res, res.error || `Impossible de supprimer la chambre ${room.room_number}.`);
        },
      }),
    [ask, router, flash, refused]
  );

  const formElement = (
    <>
      <RoomFormSheet key={`room-${form.room?.id ?? "new"}`} open={form.open} onOpenChange={setFormOpen} room={form.room} pending={isPending} onSubmit={save} />
      <RoomRangeSheet key={`range-${rangeKey}`} open={rangeOpen} onOpenChange={setRangeOpen} pending={isPending} onSubmit={saveRange} />
    </>
  );

  return { openCreate, openRange, openEdit, askRemove, setSidesByParity, formElement };
}
