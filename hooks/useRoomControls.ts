"use client";

import { useCallback } from "react";
import type { HotelRoom } from "@/utils/roomsData";
import { returnRoomToService, updateRoomHeadcount, updateRoomStayState } from "@/app/actions";
import { STAY_MESSAGE, STAY_RESULT, type StayState } from "@/lib/rooms";
import { useCleaningCycle } from "./useCleaningCycle";
import type { HotelState } from "./useHotelState";

/** What one may change on a room; an action is absent without its permission. */
export interface RoomControls {
  pending: boolean;
  onStay?: (room: HotelRoom, state: StayState) => void;
  onHeadcount?: (room: HotelRoom, adults: number, children: number) => void;
  onClean?: (room: HotelRoom) => void;
  onReturn?: (room: HotelRoom) => void;
}

/** The room detail's actions, as the caller's permissions allow: arrival or departure and guest count (`stay`), next cleaning step (`cleaning`), back in service (`service`). */
export function useRoomControls(p: HotelState, options: { stay: boolean; cleaning: boolean; service: boolean }): RoomControls {
  const { run, refused, patchRoom, flash, isPending } = p;
  const cycleCleaning = useCleaningCycle(p);

  const setStayState = useCallback(
    (room: HotelRoom, state: StayState) =>
      run(async () => {
        // applies only if the room is still as shown (lib/server/clash.ts)
        const res = await updateRoomStayState(room.id, state, { is_occupied: room.is_occupied, cleaning_status: room.cleaning_status });
        if (res.success) {
          patchRoom(room.id, STAY_RESULT[state]);
          flash("success", `Chambre ${room.room_number} : ${STAY_MESSAGE[state]}.`);
        } else refused(res, res.error || "Impossible de mettre à jour le statut du séjour.");
      }),
    [run, refused, patchRoom, flash]
  );

  // Guest count: shown at once, put back if the server refuses.
  const setHeadcount = useCallback(
    (room: HotelRoom, adults: number, children: number) =>
      run(async () => {
        const before = { adult_count: room.adult_count, child_count: room.child_count };
        patchRoom(room.id, { adult_count: adults, child_count: children });
        const res = await updateRoomHeadcount(room.id, adults, children, { adult_count: room.adult_count ?? null, child_count: room.child_count ?? null });
        if (!res.success) {
          patchRoom(room.id, before);
          refused(res, `Impossible de mettre à jour le nombre de clients de la chambre ${room.room_number}.`);
        }
      }),
    [run, refused, patchRoom, flash]
  );

  const returnToService = useCallback(
    (room: HotelRoom) =>
      run(async () => {
        const res = await returnRoomToService(room.id, room.out_of_service_at ?? "");
        if (!res.success) return refused(res, res.error || "Impossible de remettre la chambre en service.");
        patchRoom(room.id, { out_of_service_at: null, out_of_service_reason: null });
        flash("success", `Chambre ${room.room_number} de nouveau en service.`);
      }),
    [run, refused, patchRoom, flash]
  );

  return {
    pending: isPending,
    onStay: options.stay ? setStayState : undefined,
    onHeadcount: options.stay ? setHeadcount : undefined,
    onClean: options.cleaning ? cycleCleaning : undefined,
    onReturn: options.service ? returnToService : undefined,
  };
}
