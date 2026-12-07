import { describe, expect, it } from "vitest";
import { formatUtcOffset, hotelOffsetMinutes } from "./datetime";

describe("hotel time zone label", () => {
  it("reads the hotel's offset (Tunis is UTC+1 all year)", () => {
    expect(hotelOffsetMinutes(Date.UTC(2026, 0, 15, 12, 0))).toBe(60);
    expect(hotelOffsetMinutes(Date.UTC(2026, 6, 15, 23, 59, 30))).toBe(60);
  });
  it("writes offsets the way people read them", () => {
    expect(formatUtcOffset(60)).toBe("UTC+1");
    expect(formatUtcOffset(0)).toBe("UTC");
    expect(formatUtcOffset(-210)).toBe("UTC-3:30");
    expect(formatUtcOffset(330)).toBe("UTC+5:30");
  });
});
