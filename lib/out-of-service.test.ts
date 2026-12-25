import { describe, expect, it } from "vitest";
import type { HotelRoom } from "@/utils/roomsData";
import { matchesRoomFilter, roomHeadline, roomStatusCounts, ticketStatsByRoom, type RoomFilter } from "./rooms";
import { countRoomsNeedingAttention, roomNameOf, roomNumberOf } from "./tickets";

const room = (over: Partial<HotelRoom>) => ({ id: 1, room_number: "1204", floor: 1, block: "A", is_occupied: false, cleaning_status: "CLEAN", ...over }) as HotelRoom;
const out = { out_of_service_at: "2026-12-25T10:00:00Z", out_of_service_reason: "Climatisation inefficace" };

describe("a room out of service", () => {
  it("is never counted as ready, and the counts still add up", () => {
    const rooms = [room({}), room({ ...out }), room({ ...out, cleaning_status: "DIRTY" }), room({ ...out, is_occupied: true }), room({ cleaning_status: "CLEANING" })];
    const c = roomStatusCounts(rooms);
    expect(c).toMatchObject({ vacantClean: 1, outOfService: 2, occupied: 1, inCleaning: 1, vacantDirty: 0 });
    expect(c.occupied + c.vacantClean + c.vacantDirty + c.inCleaning + c.outOfService).toBe(rooms.length);
  });

  it("shows under « À traiter » and « Hors service », not among the rooms to give or to clean", () => {
    const shown = (["ALL", "ATTENTION", "OUT_OF_SERVICE", "VACANT", "VACANT_CLEAN", "DIRTY", "IN_CLEANING"] as RoomFilter[]).filter((f) => matchesRoomFilter(room({ ...out }), f));
    expect(shown).toEqual(["ALL", "ATTENTION", "OUT_OF_SERVICE"]);
    expect(matchesRoomFilter(room({ ...out, cleaning_status: "DIRTY" }), "DIRTY")).toBe(false);
    expect(roomHeadline(room({ ...out })).label).toBe("Hors service");
  });

  it("needs someone, even clean and without a request", () => {
    expect(countRoomsNeedingAttention([room({ ...out }), room({ id: 2 })], [])).toBe(1);
  });
});

describe("a request from a guest review", () => {
  it("may have no room", () => {
    expect(roomNumberOf({ source: "review", room: null })).toBe("Avis");
    expect(roomNameOf({ source: "review", room: null })).toBe("Avis client");
    expect(roomNameOf({ source: "review", room: { room_number: "1204" } })).toBe("Chambre 1204");
    expect(ticketStatsByRoom([{ room_id: null, status: "OPEN", priority: "STANDARD" }] as never).size).toBe(0);
  });
});
