import { describe, expect, it } from "vitest";
import type { HotelRoom, Reclamation } from "@/utils/roomsData";
import { summarizeRooms } from "@/utils/roomAnalytics";
import { MAX_PERIOD_DAYS, byDepartment, change, formatDuration, occupancyByDay, receivedByDay, receivedByHour, receivedByWeekdayHour, heatLevel, resolvePeriod, summarize } from "./analytics";

const TODAY = "2026-12-01";

describe("periods", () => {
  it("counts back from today, today included, with the same length just before", () => {
    const p = resolvePeriod({ period: "7" }, TODAY);
    expect([p.from, p.to, p.days.length]).toEqual(["2026-11-25", "2026-12-01", 7]);
    expect([p.prevFrom, p.prevTo]).toEqual(["2026-11-18", "2026-11-24"]);
  });

  it("runs this month from the 1st, and compares with as many days before", () => {
    const p = resolvePeriod({ period: "month" }, "2026-12-10");
    expect([p.from, p.to, p.days.length, p.prevFrom, p.prevTo]).toEqual(["2026-12-01", "2026-12-10", 10, "2026-11-21", "2026-11-30"]);
  });

  it("takes custom dates in order, caps them, and falls back to 30 days on anything odd", () => {
    expect(resolvePeriod({ period: "custom", from: "2026-11-01", to: "2026-11-15" }, TODAY).days.length).toBe(15);
    expect(resolvePeriod({ period: "custom", from: "2020-01-01", to: "2026-11-15" }, TODAY).days.length).toBe(MAX_PERIOD_DAYS);
    for (const bad of [{ period: "custom", from: "2026-11-15", to: "2026-11-01" }, { period: "custom", from: "x", to: "y" }, { period: "weird" }, {}]) {
      const p = resolvePeriod(bad, TODAY);
      expect([p.id, p.days.length]).toEqual(["30", 30]);
    }
  });
});

describe("request numbers", () => {
  const tickets = [
    { department: "TECHNICAL", room_id: 1, created_at: "2026-11-30T08:00:00Z", resolved_at: "2026-11-30T09:30:00Z" },
    { department: "TECHNICAL", room_id: 1, created_at: "2026-11-30T23:30:00Z", resolved_at: null },
    { department: "HOUSEKEEPING", room_id: 2, created_at: "2026-11-20T10:00:00Z", resolved_at: "2026-11-25T10:00:00Z" },
    { department: "HOUSEKEEPING", room_id: 2, created_at: "2026-11-21T10:00:00Z", resolved_at: null },
  ];

  it("counts received and resolved by hotel day, and the mean time to resolve", () => {
    const s = summarize(tickets, "2026-11-25", "2026-12-01");
    expect(s.received).toBe(2);
    expect(s.resolved).toBe(2);
    expect(s.avgResolutionMinutes).toBe((90 + 5 * 1440) / 2);
  });

  it("puts a request on its hotel day and hour", () => {
    const days = ["2026-11-30", "2026-12-01"];
    expect(receivedByDay(tickets, days)).toEqual([1, 1]);
    const hours = receivedByHour(tickets, "2026-11-30", "2026-12-01");
    expect(hours[9]).toBe(1);
    expect(hours[0]).toBe(1);
  });

  it("puts a request on its hotel weekday and hour, for one service or all", () => {
    const all = receivedByWeekdayHour(tickets, "2026-11-30", "2026-12-01");
    expect(all[0][9]).toBe(1);
    expect(all[1][0]).toBe(1);
    expect(all.flat().reduce((a, b) => a + b, 0)).toBe(2);
    expect(receivedByWeekdayHour(tickets, "2026-11-30", "2026-12-01", "HOUSEKEEPING").flat().every((v) => v === 0)).toBe(true);
    expect(receivedByWeekdayHour(tickets, "2026-11-20", "2026-11-21", "HOUSEKEEPING")[4][11]).toBe(1);
  });

  it("shades a count by its share of the busiest", () => {
    expect([0, 1, 2, 3, 4, 8].map((c) => heatLevel(c, 8))).toEqual([0, 1, 1, 2, 2, 4]);
    expect(heatLevel(3, 0)).toBe(0);
  });

  it("compares departments with the period before, busiest first", () => {
    const rows = byDepartment(tickets, { from: "2026-11-25", to: "2026-12-01", prevFrom: "2026-11-18", prevTo: "2026-11-24" });
    expect(rows.map((r) => [r.department, r.received, r.previous, r.resolved])).toEqual([
      ["TECHNICAL", 2, 0, 1],
      ["HOUSEKEEPING", 0, 2, 1],
    ]);
  });

  it("gives a change in percent, and none without a base", () => {
    expect(change(15, 10)).toBe(50);
    expect(change(5, 10)).toBe(-50);
    expect(change(5, 0)).toBeNull();
    expect(change(null, 3)).toBeNull();
  });
});

describe("occupancy", () => {
  it("counts a room on the nights a stay covers, once even with two guests", () => {
    const stays = [
      { room_id: 1, check_in_date: "2026-11-28T13:00:00Z", check_out_date: "2026-11-30T09:00:00Z" },
      { room_id: 1, check_in_date: "2026-11-28T13:00:00Z", check_out_date: "2026-11-30T09:00:00Z" },
      { room_id: 2, check_in_date: "2026-11-29T13:00:00Z", check_out_date: null },
    ];
    expect(occupancyByDay(stays, 4, ["2026-11-27", "2026-11-28", "2026-11-29", "2026-11-30"])).toEqual([0, 0.25, 0.5, 0.25]);
    expect(occupancyByDay(stays, 0, ["2026-11-28"])).toEqual([0]);
  });

  it("keeps a room occupied past the planned departure until the guest leaves", () => {
    const planned = { room_id: 1, check_in_date: "2026-11-28T13:00:00Z", check_out_date: "2026-11-29T10:00:00Z" };
    const days = ["2026-11-28", "2026-11-29", "2026-11-30"];
    expect(occupancyByDay([{ ...planned, status: "ACTIVE" }], 1, days)).toEqual([1, 1, 1]);
    expect(occupancyByDay([{ ...planned, status: "CHECKED_OUT" }], 1, days)).toEqual([1, 0, 0]);
  });
});

describe("durations", () => {
  it("reads as minutes, hours or days", () => {
    expect(formatDuration(45)).toBe("45 min");
    expect(formatDuration(65)).toBe("1 h 05");
    expect(formatDuration(3 * 1440 + 125)).toBe("3 j 2 h");
    expect(formatDuration(null)).toBe("–");
  });
});

describe("summarizeRooms", () => {
  const room = (id: number, room_number: string) => ({ id, room_number }) as HotelRoom;
  const request = (room_id: number | null) => ({ room_id }) as Reclamation;
  it("ranks the rooms with requests, and those with two or more; a request without a room counts for none", () => {
    const { reported, repeated } = summarizeRooms([room(1, "1001"), room(2, "1002"), room(3, "1003"), room(4, "1004")], [request(3), request(2), request(3), request(1), request(null)]);
    expect(reported.map((r) => [r.room.room_number, r.count])).toEqual([["1003", 2], ["1001", 1], ["1002", 1]]);
    expect(repeated.map((r) => r.room.room_number)).toEqual(["1003"]);
  });
});
