import { describe, expect, it } from "vitest";
import type { HotelRoom } from "@/utils/roomsData";
import { emptyReport, isBlank, latestPerDay, readReport, readyChoices, readyRefusal, signProblem, splitRooms, timesProblem } from "./floor-report";

const room = (room_number: string, more: Partial<HotelRoom> = {}): HotelRoom => ({ id: Number(room_number), room_number, floor: 1, block: "A", is_occupied: false, cleaning_status: "CLEAN", ...more });
const rooms = [room("1001", { room_type: "DOUBLE" }), room("1002", { room_type: "TRIPLE" }), room("1003"), room("1004", { is_occupied: true }), room("1005", { cleaning_status: "DIRTY" }), room("1006", { out_of_service_at: "2027-01-01" })];
const report = (more: object) => readReport({ ...emptyReport(), ...more });

describe("a room said to be ready", () => {
  it("is free, clean, in service and of the right type when its type is known", () => {
    expect(rooms.map((r) => readyRefusal(r, "DOUBLE"))).toEqual([null, "La 1002 est une triple.", null, "La 1004 est occupée.", "La 1005 n’est pas prête : à nettoyer.", "La 1006 est hors service."]);
    expect(readyRefusal(undefined, "DOUBLE")).toBe("Cette chambre n’existe pas.");
  });
  it("is offered once, the rooms without a type apart", () => {
    const names = (c: ReturnType<typeof readyChoices>) => [c.typed.map((r) => r.room_number), c.untyped.map((r) => r.room_number)];
    expect(names(readyChoices(rooms, "DOUBLE", emptyReport()))).toEqual([["1001"], ["1003"]]);
    expect(names(readyChoices(rooms, "DOUBLE", report({ ready: { DOUBLE: ["1001"], TRIPLE: ["1003"] } })))).toEqual([[], []]);
  });
});

describe("signing", () => {
  it("refuses a room that is no longer ready, unless it was already in the signed report", () => {
    const now = report({ ready: { DOUBLE: ["1004"] } });
    expect(signProblem(now, rooms)).toBe("La 1004 est occupée. Retirez-la des chambres prêtes.");
    expect(signProblem(now, rooms, now)).toBeNull();
    expect(signProblem(report({ ready: { DOUBLE: ["1003"], TRIPLE: ["1003"] } }), rooms)).toMatch(/deux fois/);
  });
  it("refuses unknown rooms, hours in the wrong order and a shower in the guest's own room", () => {
    expect(signProblem(report({ redCard: ["9999"] }), rooms)).toBe("La chambre 9999 n’existe pas.");
    expect(signProblem(report({ dayUse: [{ room: "1001", from: "18:00", to: "10:00" }] }), rooms)).toMatch(/précède/);
    expect(signProblem(report({ showers: [{ guest: "1001", shower: "1001", from: "12:00", to: "12:30" }] }), rooms)).toMatch(/la même/);
    expect(signProblem(report({ showers: [{ guest: "1004", shower: "1001", from: "12:00", to: "12:30" }] }), rooms)).toBeNull();
  });
});

describe("the content", () => {
  it("drops what is not a complete row", () => {
    expect(readReport({ late: [{ room: "1001", until: "25:00" }, { room: " 1001 ", until: "14:00" }, null], ready: null, redCard: ["1001", "1001", 4], passes: 5 })).toEqual({ ...emptyReport(), late: [{ room: "1001", until: "14:00" }], redCard: ["1001"] });
    expect([isBlank(readReport("x")), isBlank(report({ passes: "4" })), isBlank(report({ ready: { TRIPLE: ["1002"] } }))]).toEqual([true, false, false]);
  });
  it("reads several room numbers typed in one go", () => {
    expect(splitRooms("1001, 1002;1002 77", rooms)).toEqual({ known: ["1001", "1002"], unknown: ["77"] });
  });
  it("needs both hours, in order", () => {
    expect([timesProblem("10:00", "18:00"), timesProblem("10:00", ""), timesProblem("10:00", "10:00")].map(Boolean)).toEqual([false, true, true]);
  });
  it("lists each day once, at its latest version", () => {
    const at = (day: string, version: number) => ({ day, version, signed_at: "", signed_name: null });
    expect(latestPerDay([at("2027-01-01", 1), at("2027-01-02", 1), at("2027-01-02", 2)]).map((s) => [s.day, s.version])).toEqual([["2027-01-02", 2], ["2027-01-01", 1]]);
  });
});
