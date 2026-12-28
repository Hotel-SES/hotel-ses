import { describe, expect, it } from "vitest";
import { addDays, addMonths, dayPlan, formatDayList, formatDayTitle, formatLongDay, formatSpan, shiftPart, shortHours, paintLabel, indexCalendar, isDate, monthDates, onShift, totals, usualWeekMinutes, weekDates, weekStart, weekdayOf, type CalendarData } from "./calendar";

// 2026-11-30 is a Monday.
const MONDAY = "2026-11-30";

const data: CalendarData = {
  usual: [
    { staff_id: 1, weekday: 1, start_time: "07:00:00", end_time: "15:00:00" },
    { staff_id: 1, weekday: 2, start_time: "23:00:00", end_time: "07:00:00" },
    { staff_id: 2, weekday: 1, start_time: "08:30:00", end_time: "17:15:00" },
  ],
  entries: [
    { staff_id: 1, work_date: MONDAY, is_day_off: false, planned_start: null, planned_end: null, actual_start: "07:00:00", actual_end: "15:30:00", note: "a fini tard" },
    { staff_id: 2, work_date: MONDAY, is_day_off: true, planned_start: null, planned_end: null, actual_start: null, actual_end: null, note: null },
    { staff_id: 2, work_date: "2026-12-03", is_day_off: false, planned_start: "10:00:00", planned_end: "14:00:00", actual_start: null, actual_end: null, note: null },
  ],
  absences: [{ id: 1, staff_id: 1, starts_on: "2026-12-02", ends_on: "2026-12-04", kind: "sick", note: null }],
};
const index = indexCalendar(data);

describe("dates", () => {
  it("knows a real date from text that looks like one", () => {
    expect(isDate(MONDAY)).toBe(true);
    for (const value of ["2026-02-30", "2026-13-01", "30/11/2026", "", null, 20261130]) expect(isDate(value)).toBe(false);
  });

  it("counts weekdays the ISO way and finds the week", () => {
    expect(weekdayOf(MONDAY)).toBe(1);
    expect(weekdayOf("2026-12-06")).toBe(7);
    expect(weekStart("2026-12-06")).toBe(MONDAY);
    expect(weekDates("2026-12-03")).toEqual(["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05", "2026-12-06"]);
  });

  it("crosses months and years", () => {
    expect(addDays("2026-12-31", 1)).toBe("2027-01-01");
    expect(addDays("2028-03-01", -1)).toBe("2028-02-29");
    expect(addMonths("2026-01-31", 1)).toBe("2026-02-28");
    expect(addMonths("2026-12-15", 1)).toBe("2027-01-15");
    expect(addMonths("2026-01-15", -1)).toBe("2025-12-15");
  });

  it("lays a month out in whole weeks", () => {
    const december = monthDates("2026-12-10");
    expect(december[0]).toBe("2026-11-30");
    expect(december.at(-1)).toBe("2027-01-03");
    expect(december.length % 7).toBe(0);
    expect(monthDates("2027-02-10")).toHaveLength(28); // 1 February 2027 is a Monday
  });

  it("writes a day in words", () => {
    expect(formatLongDay(MONDAY)).toBe("lundi 30 novembre 2026");
  });
});

describe("titles", () => {
  it("names a day and a span of days", () => {
    expect(formatDayTitle("2026-12-25")).toBe("Vendredi 25 décembre");
    expect(formatSpan("2026-12-21", "2026-12-27")).toBe("21 – 27 décembre");
    expect(formatSpan("2026-12-28", "2027-01-03")).toBe("28 décembre – 3 janvier");
    expect(formatSpan("2026-12-28", "2027-01-03", true)).toBe("28 déc. – 3 janv.");
  });

  it("shortens hours and tells the part of the day they start in", () => {
    expect(shortHours({ start: "07:00", end: "15:00" })).toBe("07–15");
    expect(shortHours({ start: "07:30", end: "16:00" })).toBe("07:30–16");
    const parts = ["07:00", "15:00", "23:00"].map((start) => shiftPart({ start, end: "00:00" }));
    expect(new Set(parts).size).toBe(3);
  });
});

describe("dayPlan", () => {
  it("takes the usual week when the date says nothing else", () => {
    expect(dayPlan(index, 1, "2026-12-07").planned).toEqual({ start: "07:00", end: "15:00" });
    expect(dayPlan(index, 1, "2026-12-09").planned).toBeNull();
  });

  it("lets a dated day win: a day off, or other hours", () => {
    const off = dayPlan(index, 2, MONDAY);
    expect(off.planned).toBeNull();
    expect(off.changed).toBe(true);
    const other = dayPlan(index, 2, "2026-12-03");
    expect(other.planned).toEqual({ start: "10:00", end: "14:00" });
    expect(other.changed).toBe(true);
  });

  it("keeps the usual hours when the dated day only records what was worked", () => {
    const day = dayPlan(index, 1, MONDAY);
    expect(day.planned).toEqual({ start: "07:00", end: "15:00" });
    expect(day.changed).toBe(false);
    expect(day.actual).toEqual({ start: "07:00", end: "15:30" });
    expect(day.note).toBe("a fini tard");
  });

  it("finds the absence that covers a date", () => {
    expect(dayPlan(index, 1, "2026-12-02").absence?.kind).toBe("sick");
    expect(dayPlan(index, 1, "2026-12-04").absence?.kind).toBe("sick");
    expect(dayPlan(index, 1, "2026-12-05").absence).toBeNull();
  });
});

describe("totals", () => {
  it("adds planned time, night shifts included, and leaves absence days out", () => {
    // Monday 8 h; Tuesday night 8 h; Wednesday to Friday absent (nothing planned anyway)
    expect(totals(index, 1, weekDates(MONDAY)).planned).toBe(16 * 60);
    expect(usualWeekMinutes(index, 1)).toBe(16 * 60);
    expect(usualWeekMinutes(index, 2)).toBe(8 * 60 + 45);
  });

  it("compares worked time with what was planned on the same days", () => {
    const week = totals(index, 1, weekDates(MONDAY));
    expect(week.daysEntered).toBe(1);
    expect(week.worked - week.plannedWhereWorked).toBe(30);
  });

  it("drops a planned day that falls in an absence", () => {
    const withAbsence = indexCalendar({ ...data, absences: [{ id: 2, staff_id: 1, starts_on: MONDAY, ends_on: MONDAY, kind: "leave", note: null }] });
    expect(totals(withAbsence, 1, weekDates(MONDAY)).planned).toBe(8 * 60);
  });
});

describe("onShift", () => {
  it("is true inside the day's hours, false at the end", () => {
    expect(onShift(index, 1, MONDAY, "08:00")).toBe(true);
    expect(onShift(index, 1, MONDAY, "06:59")).toBe(false);
    expect(onShift(index, 1, MONDAY, "15:00")).toBe(false);
  });

  it("follows a night shift past midnight", () => {
    expect(onShift(index, 1, "2026-12-01", "23:30")).toBe(true);
    expect(onShift(index, 1, "2026-12-01", "22:59")).toBe(false);
    expect(onShift(index, 1, "2026-12-08", "23:30")).toBe(true);
    expect(onShift(index, 1, "2026-12-09", "06:30")).toBe(true);
    expect(onShift(index, 1, "2026-12-09", "07:00")).toBe(false);
  });

  it("is false for someone absent, even during their hours", () => {
    // absent from 2 December: the night that started on the 1st is cut at midnight
    expect(onShift(index, 1, "2026-12-02", "06:30")).toBe(false);
  });

  it("respects a dated day off and dated hours", () => {
    expect(onShift(index, 2, MONDAY, "09:00")).toBe(false);
    expect(onShift(index, 2, "2026-12-03", "11:00")).toBe(true);
    expect(onShift(index, 2, "2026-12-07", "09:00")).toBe(true);
  });
});

describe("painting the planning", () => {
  it("lists the days painted, in order, once each", () => {
    expect(formatDayList(["2026-12-15", "2026-12-14", "2026-12-15"])).toBe("lun 14/12 et mar 15/12");
    expect(formatDayList(["2026-12-14"])).toBe("lun 14/12");
    expect(formatDayList([])).toBe("");
  });

  it("shortens a long list", () => {
    const days = Array.from({ length: 7 }, (_, i) => addDays("2026-12-14", i));
    expect(formatDayList(days)).toBe("lun 14/12, mar 15/12, mer 16/12, jeu 17/12 et 3 autres jours");
  });

  it("names what is painted", () => {
    expect(paintLabel({ kind: "hours", hours: { start: "07:00", end: "15:00" } })).toMatch(/^Matin /);
    expect(paintLabel({ kind: "hours", hours: { start: "09:00", end: "17:00" } })).not.toMatch(/Matin|Soir|Nuit/);
    expect(paintLabel({ kind: "off" })).toBe("Repos");
    expect(paintLabel({ kind: "usual" })).toBe("Horaire habituel");
    expect(paintLabel({ kind: "absence", absence: "sick" })).toBe("Maladie");
  });
});
