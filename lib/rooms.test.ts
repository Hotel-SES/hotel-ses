import { describe, expect, it } from "vitest";
import { blockOptions, floorLabel, floorOptions, floorProblem, nextStay, rangeNumbers, roomLayout, roomLocation, roomNumberProblem, roomParity, skippedRoomsNote, type LayoutOptions } from "./rooms";
import { blockCatalog, type BlockItem } from "./lists";
import type { HotelRoom } from "@/utils/roomsData";

const room = (id: number, room_number: string, floor: number, block: string): HotelRoom => ({ id, room_number, floor, block, is_occupied: false, cleaning_status: "CLEAN" });
const item = (code: string, label: string, position: number, archived = false): BlockItem => ({ id: position, code, label, department: null, position, archived_at: archived ? "2026-12-04T10:00:00Z" : null });

// the list puts « Annexe » before « Bloc A »: the plan follows the list, not the codes
const blocks = blockCatalog([item("BLOCK_A", "Bloc A", 20), item("ANNEXE", "Annexe", 10), item("OLD", "Ancien", 30, true)]);
const options = (sidesByParity: boolean): LayoutOptions => ({ blockName: blocks.label, blockOrder: blocks.order, sidesByParity });

describe("floors", () => {
  it("names the ground floor and basements", () => {
    expect([2, 1, 0, -1, -2].map(floorLabel)).toEqual(["Étage 2", "Étage 1", "Rez-de-chaussée", "Sous-sol", "Sous-sol 2"]);
  });

  it("offers the floors present, lowest first", () => {
    expect(floorOptions([{ floor: 2 }, { floor: -1 }, { floor: 0 }, { floor: 2 }]).map((o) => o.label)).toEqual(["Tous les étages", "Sous-sol", "Rez-de-chaussée", "Étage 2"]);
  });

  it("refuses floors out of range or not whole", () => {
    expect(floorProblem(0)).toBeNull();
    expect(floorProblem(-5)).toBeNull();
    expect(floorProblem(200)).toBeNull();
    expect(floorProblem(-6)).not.toBeNull();
    expect(floorProblem(201)).not.toBeNull();
    expect(floorProblem(1.5)).not.toBeNull();
  });
});

describe("room numbers", () => {
  it("accepts numbers as written on the door, up to 10 characters", () => {
    for (const ok of ["1005", "12A", "V-3", "1013"]) expect(roomNumberProblem(ok)).toBeNull();
    for (const bad of ["", "12 A", "12/3", "12345678901", "ü1"]) expect(roomNumberProblem(bad)).not.toBeNull();
  });

  it("reads the parity of the digits", () => {
    expect(["1001", "12A", "B-7", "A"].map(roomParity)).toEqual(["odd", "even", "odd", "odd"]);
  });
});

describe("series of rooms", () => {
  it("counts every number, or every other one", () => {
    expect(rangeNumbers({ from: 101, to: 105, step: 1, skipEnding: "" })).toEqual({ numbers: ["101", "102", "103", "104", "105"] });
    expect(rangeNumbers({ from: 3001, to: 3009, step: 2, skipEnding: "" })).toEqual({ numbers: ["3001", "3003", "3005", "3007", "3009"] });
  });

  it("leaves out a number ending", () => {
    expect(rangeNumbers({ from: 1010, to: 1015, step: 1, skipEnding: "13" })).toEqual({ numbers: ["1010", "1011", "1012", "1014", "1015"] });
  });

  it("refuses an empty, reversed or too long run", () => {
    expect(rangeNumbers({ from: 10, to: 5, step: 1, skipEnding: "" })).toHaveProperty("problem");
    expect(rangeNumbers({ from: Number.NaN, to: 5, step: 1, skipEnding: "" })).toHaveProperty("problem");
    expect(rangeNumbers({ from: 13, to: 13, step: 1, skipEnding: "13" })).toHaveProperty("problem");
    expect(rangeNumbers({ from: 1, to: 1000, step: 1, skipEnding: "" })).toHaveProperty("problem");
    expect(rangeNumbers({ from: 1, to: 5, step: 1, skipEnding: "abcd" })).toHaveProperty("problem");
  });
});

describe("blocks", () => {
  it("offers the blocks present in the list's order, archived ones by name", () => {
    expect(blockOptions([room(1, "1", 1, "BLOCK_A"), room(2, "2", 1, "OLD"), room(3, "3", 1, "ANNEXE")], blocks.label, blocks.order).map((o) => o.label)).toEqual([
      "Tous les blocs",
      "Annexe",
      "Bloc A",
      "Ancien",
    ]);
  });

  it("names a room's place", () => {
    expect(roomLocation({ floor: 0, block: "ANNEXE" }, blocks.label)).toBe("Rez-de-chaussée · Annexe");
  });
});

describe("room plan", () => {
  const rooms = [room(1, "1002", 1, "BLOCK_A"), room(2, "1001", 1, "BLOCK_A"), room(3, "12", 1, "ANNEXE"), room(4, "10", 1, "ANNEXE"), room(5, "9", 0, "ANNEXE"), room(6, "1003", 1, "BLOCK_A")];

  it("goes floor by floor, then in the list's block order", () => {
    const plan = roomLayout(rooms, options(true));
    expect(plan.map((f) => f.floor)).toEqual([0, 1]);
    expect(plan[1].blocks.map((b) => b.label)).toEqual(["Annexe", "Bloc A"]);
  });

  it("splits each corridor into odd and even numbers when the hotel does", () => {
    const blockA = roomLayout(rooms, options(true))[1].blocks[1];
    expect(blockA.sides.map((s) => [s.side, s.from, s.to])).toEqual([
      ["odd", "1001", "1003"],
      ["even", "1002", "1002"],
    ]);
  });

  it("shows one row in number order otherwise", () => {
    const annexe = roomLayout(rooms, options(false))[1].blocks[0];
    expect(annexe.sides).toHaveLength(1);
    expect(annexe.sides[0].side).toBe("all");
    expect(annexe.sides[0].rooms.map((r) => r.room_number)).toEqual(["10", "12"]);
  });
});

describe("skippedRoomsNote", () => {
  it("says nothing when no room was left alone, and agrees in number", () => {
    expect(skippedRoomsNote(0)).toBe("");
    expect(skippedRoomsNote(1)).toBe("1 chambre modifiée entre-temps est restée telle quelle.");
    expect(skippedRoomsNote(3)).toBe("3 chambres modifiées entre-temps sont restées telles quelles.");
  });
});

describe("nextStay", () => {
  it("offers an arrival for a free room and a departure for an occupied one", () => {
    expect(nextStay({ is_occupied: false })).toBe("OCCUPIED");
    expect(nextStay({ is_occupied: true })).toBe("VACANT_DIRTY");
  });
});
