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
    expect(allowed("accounts.manage")).toEqual(["admin"]);
    expect(allowed("rooms.inventory")).toEqual(["admin"]);
    expect(allowed("access.view")).toEqual(["admin"]);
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
    expect(levels("rooms")).toEqual({ reception: "partial", rh: "partial", gm: "partial", admin: "full" });
    expect(levels("staff")).toEqual({ reception: "none", rh: "full", gm: "none", admin: "full" });
    expect(levels("analytics")).toEqual({ reception: "view", rh: "view", gm: "view", admin: "full" });
    expect(levels("dashboard")).toEqual({ reception: "full", rh: "none", gm: "full", admin: "full" });
    expect(levels("administration")).toEqual({ reception: "none", rh: "none", gm: "none", admin: "full" });
  });
});

describe("routes", () => {
  it("opens a page only with its capability", () => {
    expect(canOpenPath("reception", "/rooms/1204")).toBe(true);
    expect(canOpenPath("reception", "/staff")).toBe(false);
    expect(canOpenPath("rh", "/staff/shifts")).toBe(true);
    expect(canOpenPath("rh", "/dashboard")).toBe(false);
    for (const role of ROLES) expect(canOpenPath(role, "/admin/access")).toBe(role === "admin");
    for (const role of ROLES) expect(canOpenPath(role, "/admin/accounts")).toBe(role === "admin");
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
    for (const role of ROLES) {
      const menu = navFor(role).map((r) => r.path);
      expect(menu[0]).toBe(homeFor(role));
      for (const path of menu) expect(canOpenPath(role, path)).toBe(true);
    }
  });
});
