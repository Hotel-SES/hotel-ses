import { describe, expect, it } from "vitest";
import { CAUSE_MAX, causeProblem, openMovesByRoom, tidyCause, type RoomMove } from "./room-moves";

const move = (id: number, from: number): RoomMove => ({ id, cause: "Bruit", was_used: true, moved_at: "2027-01-02T09:00:00Z", from: { id: from, room_number: String(from) }, to: { id: 99, room_number: "99" }, moved_by: null });

describe("the cause of a move", () => {
  it("is required, and blank space is not a cause", () => {
    for (const text of ["", "   ", " a "]) expect(causeProblem(text)).toMatch(/cause/);
    expect(causeProblem("Bruit")).toBeNull();
  });

  it("is measured as it is saved", () => {
    expect(tidyCause("  Bruit \n au-dessus ")).toBe("Bruit au-dessus");
    expect(causeProblem(` ${"a".repeat(CAUSE_MAX)} `)).toBeNull();
    expect(causeProblem("a".repeat(CAUSE_MAX + 1))).toMatch(/300/);
  });
});

it("a room moved out of twice shows its latest move", () => {
  expect([...openMovesByRoom([move(5, 1), move(7, 1), move(6, 1), move(3, 2)]).values()].map((m) => m.id)).toEqual([7, 3]);
});
