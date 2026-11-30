import { describe, expect, it } from "vitest";
import { formatDifference, formatDuration, parseTime, shiftMinutes } from "./hours";

describe("parseTime", () => {
  it("reads a time as minutes after midnight", () => {
    expect(parseTime("00:00")).toBe(0);
    expect(parseTime("07:30")).toBe(450);
    expect(parseTime("23:59")).toBe(1439);
  });

  it("refuses what is not a time", () => {
    for (const value of ["", "7:30", "24:00", "12:60", "midi", "12h30"]) expect(parseTime(value)).toBeNull();
  });
});

describe("shiftMinutes", () => {
  it("measures a shift within one day", () => {
    expect(shiftMinutes("07:00", "15:00")).toBe(480);
    expect(shiftMinutes("08:15", "16:45")).toBe(510);
  });

  it("carries a night shift over midnight", () => {
    expect(shiftMinutes("23:00", "07:00")).toBe(480);
    expect(shiftMinutes("22:30", "00:00")).toBe(90);
  });

  it("treats the same start and end as empty, not as a full day", () => {
    expect(shiftMinutes("09:00", "09:00")).toBe(0);
  });

  it("gives null when a time is missing or wrong", () => {
    expect(shiftMinutes("", "15:00")).toBeNull();
    expect(shiftMinutes("07:00", "25:00")).toBeNull();
  });
});

describe("formatDuration", () => {
  it("writes hours and minutes", () => {
    expect(formatDuration(480)).toBe("8 h");
    expect(formatDuration(510)).toBe("8 h 30");
    expect(formatDuration(45)).toBe("0 h 45");
    expect(formatDuration(605)).toBe("10 h 05");
  });
});

describe("formatDifference", () => {
  it("shows extra time with a plus and less time with a minus", () => {
    expect(formatDifference(510, 480)).toBe("+0 h 30");
    expect(formatDifference(420, 480)).toBe("−1 h");
    expect(formatDifference(480, 480)).toBe("0 h");
  });
});
