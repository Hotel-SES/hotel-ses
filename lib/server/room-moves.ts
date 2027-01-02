import "server-only";
import { cookies } from "next/headers";
import { hotelWallTimeToISO, toHotelDateTimeValue } from "@/lib/datetime";
import type { RoomMove } from "@/lib/room-moves";
import { createClient } from "@/utils/supabase/server";

const MOVE_SELECT = "id, cause, was_used, moved_at, from:rooms!from_room_id(id, room_number), to:rooms!to_room_id(id, room_number), moved_by:staff!moved_by_staff_id(full_name)";

const moves = async () => createClient(await cookies()).from("room_moves");

export async function loadMovesOfDay(): Promise<RoomMove[]> {
  const midnight = hotelWallTimeToISO(`${toHotelDateTimeValue(new Date()).slice(0, 10)}T00:00`);
  const { data, error } = await (await moves()).select(MOVE_SELECT).gte("moved_at", midnight).order("id", { ascending: false });
  if (error) throw new Error(`Could not load the day's room moves: ${error.message}`);
  return data as unknown as RoomMove[];
}

export async function loadOpenMoves(): Promise<RoomMove[]> {
  const { data, error } = await (await moves()).select(MOVE_SELECT).is("closed_at", null).order("id", { ascending: false });
  if (error) throw new Error(`Could not load the rooms guests were moved out of: ${error.message}`);
  return data as unknown as RoomMove[];
}

export async function loadMoveInto(roomId: number): Promise<RoomMove | null> {
  const { data, error } = await (await moves())
    .select(`${MOVE_SELECT}, resident:residents!inner(status, room_id)`)
    .eq("to_room_id", roomId)
    .eq("resident.status", "ACTIVE")
    .eq("resident.room_id", roomId)
    .order("id", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (error) throw new Error(`Could not load the move into room ${roomId}: ${error.message}`);
  return data as unknown as RoomMove | null;
}
