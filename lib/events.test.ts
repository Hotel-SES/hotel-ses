import { describe, expect, it } from "vitest";
import { defaultRights } from "./permissions";
import {
  CALENDAR_LAYERS,
  canCreateEvents,
  canCreateOn,
  canEdit,
  cleanRecurrence,
  creatableLayers,
  eventDays,
  eventFormValues,
  eventInstants,
  eventProblem,
  eventShown,
  eventRights,
  expandOccurrences,
  parseLayers,
  rappelAt,
  rappelLabel,
  recurrenceLabel,
  splitMinutes,
  visibleLayers,
  type EventInput,
  type Recurrence,
} from "./events";

const timed: EventInput = { layer: "hotel", title: "Séminaire", allDay: false, start: "2026-12-20T10:00", end: "2026-12-20T12:00", recurrence: null, people: [], departments: [], rappels: [60] };
const allDay: EventInput = { ...timed, allDay: true, start: "2026-12-30", end: "2027-01-02" };

/** The hotel wall-clock starts of an event's occurrences in [from, to). */
function starts(start: string, recurrence: Recurrence | null, from: string, to: string, exceptions: string[] = []) {
  const iso = (wall: string) => eventInstants({ allDay: false, start: wall, end: wall }).starts_at;
  const starts_at = iso(start);
  const ends_at = new Date(new Date(starts_at).getTime() + 3_600_000).toISOString();
  return expandOccurrences({ starts_at, ends_at, recurrence }, exceptions.map(iso), iso(from), iso(to)).map((o) => eventFormValues({ starts_at: o.start, ends_at: o.end, all_day: false }).start);
}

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
    expect(eventProblem({ ...timed, rappels: [-5] })).not.toBeNull();
    expect(eventProblem({ ...timed, rappels: [600_000] })).not.toBeNull();
    expect(eventProblem({ ...timed, people: [0] })).not.toBeNull();
    // status and channel belong to marketing events
    expect(eventProblem({ ...timed, status: "idea" })).not.toBeNull();
    expect(eventProblem({ ...timed, layer: "marketing", status: "idea", channel: "instagram" })).toBeNull();
    expect(eventProblem({ ...timed, layer: "marketing", status: "nope" as never })).not.toBeNull();
  });

  it("checks a recurrence", () => {
    expect(eventProblem({ ...timed, recurrence: { freq: "week", weekdays: [1, 4], until: "2027-06-30" } })).toBeNull();
    expect(eventProblem({ ...timed, recurrence: { freq: "week", weekdays: [] } })).not.toBeNull();
    expect(eventProblem({ ...timed, recurrence: { freq: "day", weekdays: [1] } })).not.toBeNull();
    expect(eventProblem({ ...timed, recurrence: { freq: "month", until: "2026-12-01" } })).not.toBeNull();
    expect(eventProblem({ ...timed, recurrence: { freq: "month", until: "2027-01-01", count: 3 } })).not.toBeNull();
    expect(eventProblem({ ...timed, recurrence: { freq: "year", interval: 0 } })).not.toBeNull();
    expect(cleanRecurrence({ freq: "day", interval: 1, weekdays: [2], count: 4 })).toEqual({ freq: "day", count: 4 });
    expect(cleanRecurrence({ freq: "week", interval: 2, weekdays: [4, 1] })).toEqual({ freq: "week", interval: 2, weekdays: [1, 4] });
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

  it("repeats on the chosen weekdays, every N weeks, never before the first day", () => {
    // first day: Wednesday 2026-12-02; Mondays and Thursdays, every 2 weeks
    expect(starts("2026-12-02T09:00", { freq: "week", interval: 2, weekdays: [1, 4] }, "2026-11-30T00:00", "2027-01-01T00:00")).toEqual([
      "2026-12-03T09:00",
      "2026-12-14T09:00",
      "2026-12-17T09:00",
      "2026-12-28T09:00",
      "2026-12-31T09:00",
    ]);
    // no weekdays: the first day's
    expect(starts("2026-12-02T09:00", { freq: "week" }, "2026-12-01T00:00", "2026-12-20T00:00")).toEqual(["2026-12-02T09:00", "2026-12-09T09:00", "2026-12-16T09:00"]);
  });

  it("skips months without the day, ends on until (inclusive) or after count, leaves exceptions out", () => {
    expect(starts("2027-01-31T10:00", { freq: "month", count: 4 }, "2027-01-01T00:00", "2028-01-01T00:00")).toEqual([
      "2027-01-31T10:00",
      "2027-03-31T10:00",
      "2027-05-31T10:00",
      "2027-07-31T10:00",
    ]);
    expect(starts("2028-02-29T10:00", { freq: "year" }, "2028-01-01T00:00", "2036-12-31T00:00")).toEqual(["2028-02-29T10:00", "2032-02-29T10:00", "2036-02-29T10:00"]);
    expect(starts("2026-12-01T08:00", { freq: "day", interval: 3, until: "2026-12-10" }, "2026-12-01T00:00", "2027-01-01T00:00")).toEqual([
      "2026-12-01T08:00",
      "2026-12-04T08:00",
      "2026-12-07T08:00",
      "2026-12-10T08:00",
    ]);
    // an exception still counts: 3 times = the 1st, (the 2nd, deleted), the 3rd
    expect(starts("2026-12-01T08:00", { freq: "day", count: 3 }, "2026-12-01T00:00", "2027-01-01T00:00", ["2026-12-02T08:00"])).toEqual(["2026-12-01T08:00", "2026-12-03T08:00"]);
    // only what overlaps the range, and an event that does not repeat
    expect(starts("2026-12-01T08:00", { freq: "day" }, "2026-12-20T00:00", "2026-12-22T00:00")).toEqual(["2026-12-20T08:00", "2026-12-21T08:00"]);
    expect(starts("2026-12-01T08:00", null, "2026-12-01T00:00", "2026-12-02T00:00")).toEqual(["2026-12-01T08:00"]);
    expect(starts("2026-12-01T08:00", null, "2026-12-02T00:00", "2026-12-03T00:00")).toEqual([]);
  });

  it("says how an event repeats", () => {
    expect(recurrenceLabel({ freq: "week", weekdays: [4, 1], until: "2027-06-30" }, "2026-12-02")).toBe("Chaque lundi et jeudi, jusqu’au 30/06/2027");
    expect(recurrenceLabel({ freq: "month", interval: 2, count: 6 }, "2026-12-15")).toBe("Tous les 2 mois, le 15, 6 fois");
    expect(recurrenceLabel({ freq: "day" }, "2026-12-15")).toBe("Chaque jour");
  });

  it("sends a rappel minutes before; for an all-day event at 8:00 that many days before", () => {
    const start = eventInstants(timed).starts_at;
    expect(new Date(rappelAt(start, false, 90)).toISOString()).toBe("2026-12-20T07:30:00.000Z");
    expect(new Date(rappelAt(start, false, 0)).toISOString()).toBe(start);
    const first = eventInstants(allDay).starts_at;
    expect(new Date(rappelAt(first, true, 4320)).toISOString()).toBe("2026-12-27T07:00:00.000Z");
    expect(new Date(rappelAt(first, true, 0)).toISOString()).toBe("2026-12-30T07:00:00.000Z");
    expect(rappelLabel(4320, false)).toBe("3 jours avant");
    expect(rappelLabel(120, false)).toBe("2 h avant");
    expect(rappelLabel(1440, true)).toBe("La veille, à 8:00");
    expect(rappelLabel(10080, true)).toBe("1 semaine avant, à 8:00");
    expect(splitMinutes(2880)).toEqual({ amount: 2, unit: "days" });
    expect(splitMinutes(90)).toEqual({ amount: 90, unit: "minutes" });
  });

  it("lets direction create and change every event, a chef create on their service and change their own", () => {
    const chef = { id: 7, department: "HOUSEKEEPING", isSupervisor: true };
    for (const role of ["admin", "it", "gm", "marketing"] as const) {
      const r = eventRights(defaultRights(role), null);
      expect(canCreateOn(r, "hotel", null)).toBe(true);
      expect(canCreateOn(r, "marketing", null)).toBe(true);
      expect(canEdit(r, { layer: "service", department: "TECHNICAL", created_by_staff_id: 99 })).toBe(true);
    }
    // HR is not direction
    expect(canCreateEvents(eventRights(defaultRights("rh"), { id: 3, department: "HR", isSupervisor: false }))).toBe(false);
    const housekeepingChef = eventRights(defaultRights("housekeeping"), chef);
    expect(creatableLayers(housekeepingChef)).toEqual(["service"]);
    expect(canCreateOn(housekeepingChef, "hotel", null)).toBe(false);
    expect(canCreateOn(housekeepingChef, "service", "HOUSEKEEPING")).toBe(true);
    expect(canCreateOn(housekeepingChef, "service", "TECHNICAL")).toBe(false);
    expect(canEdit(housekeepingChef, { layer: "service", department: "HOUSEKEEPING", created_by_staff_id: 7 })).toBe(true);
    expect(canEdit(housekeepingChef, { layer: "service", department: "HOUSEKEEPING", created_by_staff_id: 8 })).toBe(false);
    expect(canEdit(housekeepingChef, { layer: "hotel", department: null, created_by_staff_id: 7 })).toBe(false);
    const reception = eventRights(defaultRights("reception"), { id: 9, department: "RECEPTION", isSupervisor: false });
    expect(canCreateEvents(reception)).toBe(false);
    expect(visibleLayers(reception)).not.toContain("marketing");
    expect(visibleLayers(eventRights(defaultRights("marketing"), null))).toContain("marketing");
  });

  it("reads the layers shown from the URL, every visible one when absent or unknown", () => {
    expect(parseLayers(undefined)).toEqual([...CALENDAR_LAYERS]);
    expect(parseLayers("hotel,mine")).toEqual(["mine", "hotel"]);
    expect(parseLayers("nope")).toEqual([...CALENDAR_LAYERS]);
    expect(parseLayers("marketing", ["mine", "hotel", "service"])).toEqual(["mine", "hotel", "service"]);
  });

  it("shows an event that concerns me under « Moi », whatever its layer", () => {
    const reception = eventRights(defaultRights("reception"), { id: 9, department: "RECEPTION", isSupervisor: false });
    const shoot = { layer: "marketing" as const, people: [], departments: ["RECEPTION"] };
    expect(eventShown(shoot, ["mine", "hotel", "service"], reception)).toBe(true);
    expect(eventShown(shoot, ["hotel", "service"], reception)).toBe(false);
    expect(eventShown({ ...shoot, departments: [] }, ["mine", "hotel", "service"], reception)).toBe(false);
    expect(eventShown({ ...shoot, departments: [], people: [{ id: 9, full_name: "Ahmed" }] }, ["mine"], reception)).toBe(true);
    expect(eventShown({ layer: "hotel", people: [], departments: [] }, ["hotel"], reception)).toBe(true);
    // a planned meeting reaches only its conversation's members (row rules): always theirs
    expect(eventShown({ layer: "meeting", conversation_id: 15, people: [], departments: [] }, ["mine"], reception)).toBe(true);
    expect(eventShown({ layer: "meeting", conversation_id: 15, people: [], departments: [] }, ["hotel", "service"], reception)).toBe(false);
  });

  it("refuses unknown service codes and too many services", () => {
    expect(eventProblem({ ...timed, departments: ["RECEPTION", "HOUSEKEEPING"] })).toBeNull();
    expect(eventProblem({ ...timed, departments: ["réception"] })).not.toBeNull();
    expect(eventProblem({ ...timed, departments: Array.from({ length: 51 }, (_, i) => `S${i}`) })).not.toBeNull();
  });
});
