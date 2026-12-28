import { describe, expect, it } from "vitest";
import { deadlineChoices, delayLabel, type Deadlines } from "./deadlines";

const now: Deadlines = { emergency: 15, high: 60, standard: 240, direction: 60, problems: [] };

describe("deadlines", () => {
  it("writes a time exactly", () => {
    expect([15, 60, 90, 125, 1440, 2880].map(delayLabel)).toEqual(["15 min", "1 h", "1 h 30", "2 h 05", "24 h", "2 j"]);
  });

  it("never offers an urgent request more time than a normal one", () => {
    expect(deadlineChoices("emergency", now).at(-1)).toBe(60);
    expect(deadlineChoices("high", now)).toEqual([15, 20, 30, 45, 60, 90, 120, 180, 240]);
    expect(deadlineChoices("standard", now)[0]).toBe(60);
  });

  it("offers every time for a problem and the direction, and keeps the current one", () => {
    expect(deadlineChoices("direction", now)[0]).toBe(10);
    expect(deadlineChoices("problem", now, 25).slice(0, 5)).toEqual([10, 15, 20, 25, 30]);
  });
});
