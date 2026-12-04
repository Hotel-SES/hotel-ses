import { describe, expect, it } from "vitest";
import { CALENDAR_LAYERS, alertAt, canWriteEvents, canWriteLayer, eventDays, eventFormValues, eventInstants, eventProblem, eventRights, parseLayers, type EventInput } from "./events";

const timed: EventInput = { layer: "hotel", title: "Séminaire", allDay: false, start: "2026-12-20T10:00", end: "2026-12-20T12:00", people: [], alerts: [7] };
const allDay: EventInput = { ...timed, allDay: true, start: "2026-12-30", end: "2027-01-02" };

describe("events", () => {
  it("needs a title, a layer, and an end after the start", () => {
    expect(eventProblem(timed)).toBeNull();
    expect(eventProblem(allDay)).toBeNull();
    expect(eventProblem({ ...timed, title: "  " })).not.toBeNull();
    expect(eventProblem({ ...timed, end: "2026-12-20T10:00" })).not.toBeNull();
    expect(eventProblem({ ...allDay, end: "2026-12-29" })).not.toBeNull();
    // one day only is fine for an all-day event
    expect(eventProblem({ ...allDay, end: "2026-12-30" })).toBeNull();
    expect(eventProblem({ ...timed, layer: "service" })).not.toBeNull();
    expect(eventProblem({ ...timed, layer: "service", department: "HOUSEKEEPING" })).toBeNull();
    expect(eventProblem({ ...timed, alerts: [2] })).not.toBeNull();
    expect(eventProblem({ ...timed, people: [0] })).not.toBeNull();
  });

  it("stores an all-day event from midnight to midnight after its last day (hotel time)", () => {
    expect(eventInstants(timed)).toEqual({ starts_at: "2026-12-20T09:00:00.000Z", ends_at: "2026-12-20T11:00:00.000Z" });
    expect(eventInstants(allDay)).toEqual({ starts_at: "2026-12-29T23:00:00.000Z", ends_at: "2027-01-02T23:00:00.000Z" });
    // and gives the form back what it was given
    expect(eventFormValues({ ...eventInstants(allDay), all_day: true })).toEqual({ start: "2026-12-30", end: "2027-01-02" });
    expect(eventFormValues({ ...eventInstants(timed), all_day: false })).toEqual({ start: "2026-12-20T10:00", end: "2026-12-20T12:00" });
  });

  it("covers each hotel day it runs on, across a month, not the day it ends at midnight", () => {
    expect(eventDays(eventInstants(allDay))).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
    expect(eventDays(eventInstants(timed))).toEqual(["2026-12-20"]);
    expect(eventDays(eventInstants({ allDay: false, start: "2026-12-20T22:00", end: "2026-12-21T00:00" }))).toEqual(["2026-12-20"]);
    expect(eventDays(eventInstants({ allDay: false, start: "2026-12-20T22:00", end: "2026-12-21T02:00" }))).toEqual(["2026-12-20", "2026-12-21"]);
  });

  it("alerts at 8:00 the days before; the same day an hour before an early event", () => {
    expect(new Date(alertAt(timed, 7)).toISOString()).toBe("2026-12-13T07:00:00.000Z");
    expect(new Date(alertAt(timed, 0)).toISOString()).toBe("2026-12-20T07:00:00.000Z");
    expect(new Date(alertAt({ allDay: false, start: "2026-12-20T07:30" }, 0)).toISOString()).toBe("2026-12-20T05:30:00.000Z");
    expect(new Date(alertAt({ allDay: true, start: "2026-12-30" }, 30)).toISOString()).toBe("2026-11-30T07:00:00.000Z");
  });

  it("lets management and HR write every layer, a chef their own service, and nobody else", () => {
    const chef = { department: "HOUSEKEEPING", isSupervisor: true };
    const gm = eventRights("gm", null);
    expect(canWriteLayer(gm, "hotel", null)).toBe(true);
    expect(canWriteLayer(gm, "service", "TECHNICAL")).toBe(true);
    const housekeepingChef = eventRights("housekeeping", chef);
    expect(canWriteLayer(housekeepingChef, "hotel", null)).toBe(false);
    expect(canWriteLayer(housekeepingChef, "service", "HOUSEKEEPING")).toBe(true);
    expect(canWriteLayer(housekeepingChef, "service", "TECHNICAL")).toBe(false);
    const reception = eventRights("reception", { department: "RECEPTION", isSupervisor: false });
    expect(canWriteEvents(reception)).toBe(false);
    expect(canWriteEvents(eventRights("admin", null))).toBe(true);
  });

  it("reads the layers shown from the URL, all of them when absent or unknown", () => {
    expect(parseLayers(undefined)).toEqual([...CALENDAR_LAYERS]);
    expect(parseLayers("hotel,mine")).toEqual(["mine", "hotel"]);
    expect(parseLayers("nope")).toEqual([...CALENDAR_LAYERS]);
  });
});
