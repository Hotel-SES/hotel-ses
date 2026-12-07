import { describe, expect, it } from "vitest";
import { PHONE_TABS_MAX, phoneTabsFor } from "./routes";
import { defaultRights } from "./permissions";
import { ROLES } from "./roles";

describe("phoneTabsFor", () => {
  it("gives each role its daily pages, messages, and the calendar when there is room", () => {
    expect(phoneTabsFor(defaultRights("reception"))).toEqual(["/dashboard", "/rooms", "/requests", "/messages"]);
    expect(phoneTabsFor(defaultRights("admin"))).toEqual(["/dashboard", "/rooms", "/requests", "/messages"]);
    expect(phoneTabsFor(defaultRights("rh"))).toEqual(["/staff", "/rooms", "/requests", "/messages"]);
    expect(phoneTabsFor(defaultRights("maintenance"))).toEqual(["/maintenance", "/messages", "/calendar"]);
    expect(phoneTabsFor(defaultRights("housekeeping"))).toEqual(["/housekeeping", "/messages", "/calendar"]);
  });

  it("puts the calendar first for a role whose home it is", () => {
    expect(phoneTabsFor(defaultRights("staff"))).toEqual(["/calendar", "/messages"]);
    expect(phoneTabsFor(defaultRights("marketing"))).toEqual(["/calendar", "/messages"]);
  });

  it("never has more than the limit, nor the same page twice", () => {
    for (const role of ROLES) {
      for (const chef of [false, true]) {
        const tabs = phoneTabsFor(defaultRights(role), chef);
        expect(tabs.length).toBeLessThanOrEqual(PHONE_TABS_MAX);
        expect(new Set(tabs).size).toBe(tabs.length);
      }
    }
  });
});
