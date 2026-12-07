"use client";

import { useCallback } from "react";
import type { HotelRoom } from "@/utils/roomsData";
import type { Flash } from "@/components/app/notice";
import { CLEANING_LABEL, NEXT_CLEANING } from "@/lib/rooms";
import { cycleRoomCleaning } from "@/app/actions";

/** Handler for `HousekeepingControl`: moves a room to its next cleaning state, with « Annuler ». */
export function useCleaningCycle({
  run,
  patchRoom,
  flash,
}: {
  run: (action: () => Promise<void>) => void;
  patchRoom: (id: number, patch: Partial<HotelRoom>) => void;
  flash: Flash;
}) {
  return useCallback(
    (room: HotelRoom) => {
      const next = NEXT_CLEANING[room.cleaning_status] ?? "DIRTY";
      run(async () => {
        const res = await cycleRoomCleaning(room.id, next);
        if (!res.success) return flash("danger", "Impossible de mettre à jour l’état de nettoyage.");
        patchRoom(room.id, { cleaning_status: next });
        const was = room.cleaning_status;
        flash("success", `Chambre ${room.room_number} : ${CLEANING_LABEL[next].toLowerCase()}.`, {
          label: "Annuler",
          onClick: () =>
            run(async () => {
              const undone = await cycleRoomCleaning(room.id, was);
              if (!undone.success) return flash("danger", "Impossible d’annuler.");
              patchRoom(room.id, { cleaning_status: was });
              flash("success", `Annulé : chambre ${room.room_number}, ${CLEANING_LABEL[was].toLowerCase()}.`);
            }),
        });
      });
    },
    [run, patchRoom, flash]
  );
}
