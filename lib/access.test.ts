import { describe, expect, it } from "vitest";
import { SECTIONS, accessLevel, capabilityLabel } from "./access";
import { can, type Capability } from "./permissions";
import { ROLES, type Role } from "./roles";
import { ROUTES, canOpenPath, homeFor, navFor } from "./routes";

const section = (id: string) => SECTIONS.find((s) => s.id === id)!;
const listed = SECTIONS.flatMap((s) => s.capabilities);

describe("permissions", () => {
  it("gives the admin every capability", () => {
    for (const capability of listed) expect(can("admin", capability)).toBe(true);
  });

  it("gives nothing without a role", () => {
    expect(can(null, "rooms.view")).toBe(false);
    expect(can(undefined, "rooms.view")).toBe(false);
  });

  it("keeps the split between the front desk, HR and management", () => {
    const allowed = (capability: Capability) => ROLES.filter((role) => can(role, capability));
    expect(allowed("rooms.stay")).toEqual(["reception", "admin"]);
    expect(allowed("staff.manage")).toEqual(["rh", "admin"]);
    expect(allowed("requests.delete")).toEqual(["reception", "gm", "admin"]);
    expect(allowed("rooms.inventory")).toEqual(["admin"]);
  });

  it("gives the IT manager the accounts, and nothing of daily operations", () => {
    const held = listed.filter((capability) => can("it", capability));
    expect(held).toEqual(["accounts.manage", "access.view", "audit.view"]);
    for (const capability of ["accounts.manage", "access.view", "audit.view"] as const) {
      expect(ROLES.filter((role) => can(role, capability))).toEqual(["it", "admin"]);
    }
  });
});

describe("sections", () => {
  it("lists every capability once, each with a label", () => {
    expect(new Set(listed).size).toBe(listed.length);
    for (const capability of listed) expect(capabilityLabel(capability)).not.toBe("");
    // a capability missing from the sections would not show on the access page
    const every = ROUTES.map((r) => r.capability);
    for (const capability of every) expect(listed).toContain(capability);
  });

  it("gives the admin full access to every section", () => {
    for (const s of SECTIONS) expect(accessLevel("admin", s)).toBe("full");
  });

  it("tells view-only from partial and none", () => {
    const levels = (id: string) => Object.fromEntries(ROLES.map((role) => [role, accessLevel(role, section(id))])) as Record<Role, string>;
    // HR sees rooms and advances cleaning; management reads requests and closes them
    expect(levels("rooms")).toEqual({ reception: "partial", rh: "partial", gm: "partial", it: "none", admin: "full" });
    expect(levels("staff")).toEqual({ reception: "none", rh: "full", gm: "none", it: "none", admin: "full" });
    expect(levels("analytics")).toEqual({ reception: "view", rh: "view", gm: "view", it: "none", admin: "full" });
    expect(levels("dashboard")).toEqual({ reception: "full", rh: "none", gm: "full", it: "none", admin: "full" });
    expect(levels("administration")).toEqual({ reception: "none", rh: "none", gm: "none", it: "full", admin: "full" });
  });
});

describe("routes", () => {
  it("opens a page only with its capability", () => {
    expect(canOpenPath("reception", "/rooms/1204")).toBe(true);
    expect(canOpenPath("reception", "/staff")).toBe(false);
    expect(canOpenPath("rh", "/staff/shifts")).toBe(true);
    expect(canOpenPath("rh", "/dashboard")).toBe(false);
    for (const path of ["/admin/accounts", "/admin/access", "/admin/activity"]) {
      for (const role of ROLES) expect(canOpenPath(role, path)).toBe(role === "admin" || role === "it");
    }
    for (const role of ROLES) expect(canOpenPath(role, "/admin/rooms")).toBe(role === "admin");
    for (const path of ["/dashboard", "/rooms", "/requests", "/staff", "/analytics"]) expect(canOpenPath("it", path)).toBe(false);
  });

  it("lets every account open its settings and password pages", () => {
    for (const role of ROLES) {
      expect(canOpenPath(role, "/settings")).toBe(true);
      expect(canOpenPath(role, "/account/password")).toBe(true);
    }
  });

  it("sends each role to a home page it can open, listed first in its menu", () => {
    expect(homeFor("reception")).toBe("/dashboard");
    expect(homeFor("rh")).toBe("/staff");
    expect(homeFor("it")).toBe("/admin/accounts");
    for (const role of ROLES) {
      const menu = navFor(role).map((r) => r.path);
      expect(menu[0]).toBe(homeFor(role));
      for (const path of menu) expect(canOpenPath(role, path)).toBe(true);
    }
  });
});
