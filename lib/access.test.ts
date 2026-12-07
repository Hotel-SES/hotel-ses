import { describe, expect, it } from "vitest";
import { SECTIONS, accessLevel, capabilityLabel } from "./access";
import { can, type Capability } from "./permissions";
import { ROLES, type Role } from "./roles";
import { ROUTES, barFor, canOpenPath, homeFor, navFor } from "./routes";
import { WORKSPACES, isTeamMember, workspaceForDepartment } from "./workspaces";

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
    // housekeeping moves a room's cleaning state from its workspace, without the room pages
    expect(allowed("rooms.cleaning")).toEqual(["reception", "rh", "gm", "housekeeping", "admin"]);
    expect(can("housekeeping", "rooms.view")).toBe(false);
  });

  it("pairs each team workspace with one service", () => {
    expect(workspaceForDepartment("TECHNICAL")?.id).toBe("maintenance");
    expect(workspaceForDepartment("HOUSEKEEPING")?.id).toBe("housekeeping");
    expect(workspaceForDepartment("FOOD_AND_BEVERAGE")).toBeUndefined();
    for (const workspace of Object.values(WORKSPACES)) {
      expect(ROLES.filter((role) => can(role, workspace.capability))).toEqual([workspace.id, "admin"]);
      expect(isTeamMember({ department: workspace.department }, workspace)).toBe(true);
      expect(isTeamMember({ department: "RECEPTION" }, workspace)).toBe(false);
    }
  });

  it("gives the IT manager the accounts and the lists, direction rights on the calendar, and nothing of daily operations", () => {
    const held = listed.filter((capability) => can("it", capability));
    expect(held).toEqual(["calendar.view", "reminders.assign", "events.manage", "marketing.view", "planning.view", "messages.use", "channels.manage", "accounts.manage", "access.view", "audit.view", "lists.manage"]);
    expect(ROLES.filter((role) => can(role, "lists.manage"))).toEqual(["it", "admin"]);
    expect(ROLES.filter((role) => can(role, "accounts.manage"))).toEqual(["it", "admin"]);
  });

  it("lets management read the access table and the activity log, not change accounts", () => {
    for (const capability of ["access.view", "audit.view"] as const) {
      expect(ROLES.filter((role) => can(role, capability))).toEqual(["gm", "it", "admin"]);
    }
    expect(can("gm", "accounts.manage")).toBe(false);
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
    const none = { maintenance: "none", housekeeping: "none", staff: "none", it: "none", marketing: "none" };
    expect(levels("rooms")).toEqual({ ...none, reception: "partial", rh: "partial", gm: "partial", housekeeping: "partial", admin: "full" });
    expect(levels("staff")).toEqual({ ...none, reception: "none", rh: "full", gm: "none", admin: "full" });
    expect(levels("analytics")).toEqual({ ...none, reception: "view", rh: "view", gm: "view", admin: "full" });
    expect(levels("dashboard")).toEqual({ ...none, reception: "full", rh: "none", gm: "full", admin: "full" });
    // the hotel's identity (hotel.manage) is the admin's alone: the IT manager has the rest of the section
    expect(levels("administration")).toEqual({ ...none, reception: "none", rh: "none", gm: "view", it: "partial", admin: "full" });
    expect(levels("work")).toEqual({ ...none, reception: "none", rh: "none", gm: "none", maintenance: "partial", housekeeping: "partial", admin: "full" });
  });
});

describe("routes", () => {
  it("opens a page only with its capability", () => {
    expect(canOpenPath("reception", "/rooms/1204")).toBe(true);
    expect(canOpenPath("reception", "/staff")).toBe(false);
    expect(canOpenPath("rh", "/staff/shifts")).toBe(true);
    expect(canOpenPath("rh", "/dashboard")).toBe(false);
    for (const role of ROLES) expect(canOpenPath(role, "/admin/accounts")).toBe(role === "admin" || role === "it");
    for (const path of ["/admin/access", "/admin/activity"]) {
      for (const role of ROLES) expect(canOpenPath(role, path)).toBe(role === "admin" || role === "it" || role === "gm");
    }
    // one « Configuration » page: services, fonctions and problems for IT and the admin; rooms and blocks are the admin's tabs
    for (const role of ROLES) expect(canOpenPath(role, "/admin/config")).toBe(role === "admin" || role === "it");
    expect(ROLES.filter((role) => can(role, "rooms.inventory"))).toEqual(["admin"]);
    // HR adds people but no longer edits the services
    expect(ROLES.filter((role) => can(role, "lists.manage"))).not.toContain("rh");
    for (const path of ["/dashboard", "/rooms", "/requests", "/staff", "/analytics"]) expect(canOpenPath("it", path)).toBe(false);
  });

  it("gives each team role its own workspace, and its chef the service's planning", () => {
    expect(ROLES.filter((role) => canOpenPath(role, "/maintenance"))).toEqual(["maintenance", "admin"]);
    expect(ROLES.filter((role) => canOpenPath(role, "/housekeeping"))).toEqual(["housekeeping", "admin"]);
    for (const role of ["maintenance", "housekeeping"] as const) {
      const workspace = role === "maintenance" ? "/maintenance" : "/housekeeping";
      expect(navFor(role).map((r) => r.path)).toEqual([workspace]);
      expect(navFor(role, true).map((r) => r.path)).toEqual([workspace, "/planning"]);
      for (const path of ["/dashboard", "/rooms", "/requests", "/staff", "/analytics", "/admin/accounts", "/admin/activity"]) expect(canOpenPath(role, path)).toBe(false);
    }
    expect(homeFor("maintenance")).toBe("/maintenance");
    expect(homeFor("housekeeping")).toBe("/housekeeping");
  });

  it("gives the basic role its messages and its calendar (its hours there), nothing else", () => {
    expect(listed.filter((capability) => can("staff", capability))).toEqual(["calendar.view", "messages.use"]);
    expect(navFor("staff").map((r) => r.path)).toEqual([]);
    expect(barFor("staff").map((r) => r.path)).toEqual(["/messages", "/calendar"]);
    expect(homeFor("staff")).toBe("/calendar");
    expect(canOpenPath("staff", "/planning")).toBe(false);
    for (const path of ["/dashboard", "/rooms", "/requests", "/staff", "/maintenance", "/housekeeping", "/analytics", "/admin/accounts"]) expect(canOpenPath("staff", path)).toBe(false);
  });

  it("gives everyone their agenda; the planning to HR, management, IT and the admin, and to any chef de service", () => {
    for (const role of ROLES) expect(canOpenPath(role, "/calendar")).toBe(true);
    const everyService = ["rh", "gm", "it", "admin"];
    for (const role of ROLES) {
      expect(canOpenPath(role, "/planning")).toBe(everyService.includes(role));
      expect(navFor(role).some((r) => r.path === "/planning")).toBe(everyService.includes(role));
      // a chef de service, whatever the access: their own service's planning
      expect(canOpenPath(role, "/planning", true)).toBe(true);
      expect(navFor(role, true).some((r) => r.path === "/planning")).toBe(true);
    }
    // HR plans every service; management and IT only read it
    expect(ROLES.filter((role) => can(role, "planning.edit"))).toEqual(["rh", "admin"]);
    // direction (gm, it, marketing, admin) leaves reminders for colleagues and manages every event,
    // as the database (reminders_insert, calendar_is_direction); HR is not direction
    const direction = ["gm", "it", "marketing", "admin"];
    expect(ROLES.filter((role) => can(role, "reminders.assign"))).toEqual(direction);
    expect(ROLES.filter((role) => can(role, "events.manage"))).toEqual(direction);
    expect(ROLES.filter((role) => can(role, "marketing.view"))).toEqual(direction);
    // nobody lands on the planning; only the roles with no working page (basic, marketing) on their calendar
    for (const role of ROLES) expect(homeFor(role)).not.toBe("/planning");
    for (const role of ROLES) expect(homeFor(role) === "/calendar").toBe(role === "staff" || role === "marketing");
  });

  it("gives everyone messaging, and channel creation to management, the IT manager and the admin", () => {
    for (const role of ROLES) expect(canOpenPath(role, "/messages/12")).toBe(true);
    expect(ROLES.filter((role) => can(role, "channels.manage"))).toEqual(["gm", "it", "admin"]);
    for (const role of ROLES) expect(homeFor(role)).not.toBe("/messages");
  });

  it("puts messages and the calendar in the top bar for everyone, never in the menu", () => {
    for (const role of ROLES) {
      expect(barFor(role).map((r) => r.path)).toEqual(["/messages", "/calendar"]);
      const menu = navFor(role).map((r) => r.path);
      expect(menu).not.toContain("/messages");
      expect(menu).not.toContain("/calendar");
    }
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
      // the basic role has no menu: its home (the calendar) is in the top bar
      if (menu.length) expect(menu[0]).toBe(homeFor(role));
      else expect(barFor(role).map((r) => r.path)).toContain(homeFor(role));
      for (const path of menu) expect(canOpenPath(role, path)).toBe(true);
    }
  });
});
