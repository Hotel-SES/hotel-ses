"use client";

import { useCallback, useMemo, useState, type Dispatch, type SetStateAction } from "react";
import { countOpenTickets } from "@/lib/tickets";
import type { HotelRoom, Reclamation } from "@/utils/roomsData";
import type { RoomLogMode } from "@/components/features/room/RoomLogForms";
import { useActions, useSyncedState, type Actions } from "./useActions";

export interface HotelState extends Actions {
  tickets: Reclamation[];
  setTickets: Dispatch<SetStateAction<Reclamation[]>>;

  liveRooms: HotelRoom[];
  patchRoom: (id: number, patch: Partial<HotelRoom>) => void;

  selectedRoom: HotelRoom | null;
  logMode: RoomLogMode;
  setLogMode: (mode: RoomLogMode) => void;

  openCount: number;
}

export function useHotelState({
  rooms,
  reclamations,
  selectedRoomId = null,
}: {
  rooms: HotelRoom[];
  reclamations: Reclamation[];
  selectedRoomId?: number | null;
}): HotelState {
  const actions = useActions();
  const [tickets, setTickets] = useSyncedState<Reclamation[]>(reclamations);

  const [roomOverrides, setRoomOverrides] = useSyncedState<Record<number, Partial<HotelRoom>>>(useMemo(() => ({}), [rooms]));
  const liveRooms = useMemo(
    () => (Object.keys(roomOverrides).length ? rooms.map((r) => (roomOverrides[r.id] ? { ...r, ...roomOverrides[r.id] } : r)) : rooms),
    [rooms, roomOverrides]
  );
  const patchRoom = useCallback(
    (id: number, patch: Partial<HotelRoom>) => setRoomOverrides((prev) => ({ ...prev, [id]: { ...prev[id], ...patch } })),
    []
  );

  const selectedRoom = useMemo(() => liveRooms.find((r) => r.id === selectedRoomId) ?? null, [liveRooms, selectedRoomId]);
  const [logMode, setLogMode] = useState<RoomLogMode>("NEW");

  const openCount = useMemo(() => countOpenTickets(tickets), [tickets]);

  return { ...actions, tickets, setTickets, liveRooms, patchRoom, selectedRoom, logMode, setLogMode, openCount };
}
