import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { REQUIRES, SECTIONS, accessLevel, capabilityLabel, isEditableCapability, withRight, withoutRight } from "./access";
import { ADMIN_ONLY, CAPABILITIES, can, defaultCapabilities, defaultRights, type Capability } from "./permissions";
import { ROLES, type Role } from "./roles";
import { ROUTES, afterSignIn, barFor, canOpenPath, homeFor, linksFor, navFor, navSections } from "./routes";
import { WORKSPACES, isTeamMember, workspaceForDepartment } from "./workspaces";

const section = (id: string) => SECTIONS.find((s) => s.id === id)!;
const listed = SECTIONS.flatMap((s) => s.capabilities);

describe("permissions", () => {
  it("gives the admin every capability", () => {
    for (const capability of listed) expect(can(defaultRights("admin"), capability)).toBe(true);
  });

  it("gives nothing without a role", () => {
    expect(can(null, "rooms.view")).toBe(false);
    expect(can(undefined, "rooms.view")).toBe(false);
  });

  it("keeps the split between the front desk, HR and management", () => {
    const allowed = (capability: Capability) => ROLES.filter((role) => can(defaultRights(role), capability));
    expect(allowed("rooms.stay")).toEqual(["reception", "admin"]);
    expect(allowed("staff.manage")).toEqual(["rh", "admin"]);
    expect(allowed("requests.delete")).toEqual(["reception", "gm", "admin"]);
    expect(allowed("rooms.inventory")).toEqual(["admin"]);
    // housekeeping moves a room's cleaning state from its workspace, without the room pages
    expect(allowed("rooms.cleaning")).toEqual(["reception", "rh", "gm", "housekeeping", "admin"]);
    expect(can(defaultRights("housekeeping"), "rooms.view")).toBe(false);
  });

  it("pairs each team workspace with one service", () => {
    expect(workspaceForDepartment("TECHNICAL")?.id).toBe("maintenance");
    expect(workspaceForDepartment("HOUSEKEEPING")?.id).toBe("housekeeping");
    expect(workspaceForDepartment("FOOD_AND_BEVERAGE")).toMatchObject({ path: "/service", department: "FOOD_AND_BEVERAGE", capability: "service.work" });
    expect(workspaceForDepartment("RECEPTION")).toBeUndefined();
    for (const workspace of Object.values(WORKSPACES)) {
      expect(ROLES.filter((role) => can(defaultRights(role), workspace.capability))).toEqual([workspace.id, "admin"]);
      expect(isTeamMember({ department: workspace.department }, workspace)).toBe(true);
      expect(isTeamMember({ department: "RECEPTION" }, workspace)).toBe(false);
    }
  });

  it("gives the IT manager the accounts and the lists, direction rights on the calendar, and nothing of daily operations", () => {
    const held = listed.filter((capability) => can(defaultRights("it"), capability));
    expect(held).toEqual(["calendar.view", "reminders.assign", "events.manage", "marketing.view", "planning.view", "messages.use", "accounts.manage", "access.view", "audit.view", "lists.manage"]);
    expect(ROLES.filter((role) => can(defaultRights(role), "lists.manage"))).toEqual(["it", "admin"]);
    expect(ROLES.filter((role) => can(defaultRights(role), "accounts.manage"))).toEqual(["it", "admin"]);
  });

  it("lets management read the access table and the activity log, not change accounts", () => {
    for (const capability of ["access.view", "audit.view"] as const) {
      expect(ROLES.filter((role) => can(defaultRights(role), capability))).toEqual(["gm", "it", "admin"]);
    }
    expect(can(defaultRights("gm"), "accounts.manage")).toBe(false);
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
    for (const s of SECTIONS) expect(accessLevel(defaultRights("admin"), s)).toBe("full");
  });

  it("tells view-only from partial and none", () => {
    const levels = (id: string) => Object.fromEntries(ROLES.map((role) => [role, accessLevel(defaultRights(role), section(id))])) as Record<Role, string>;
    // HR sees rooms and advances cleaning; management reads requests and closes them
    const none = { maintenance: "none", housekeeping: "none", staff: "none", it: "none", marketing: "none" };
    expect(levels("rooms")).toEqual({ ...none, reception: "partial", rh: "partial", gm: "partial", housekeeping: "partial", admin: "full" });
    expect(levels("staff")).toEqual({ ...none, reception: "none", rh: "full", gm: "none", admin: "full" });
    expect(levels("analytics")).toEqual({ ...none, reception: "view", rh: "view", gm: "view", admin: "full" });
    expect(levels("dashboard")).toEqual({ ...none, reception: "full", rh: "none", gm: "full", admin: "full" });
    // the hotel's identity (hotel.manage) is the admin's alone: the IT manager has the rest of the section
    expect(levels("administration")).toEqual({ ...none, reception: "none", rh: "none", gm: "view", it: "partial", admin: "full" });
    expect(levels("work")).toEqual({ ...none, reception: "none", rh: "none", gm: "none", maintenance: "partial", housekeeping: "partial", staff: "partial", admin: "full" });
  });
});

describe("routes", () => {
  it("opens a page only with its capability", () => {
    expect(canOpenPath(defaultRights("reception"), "/rooms/1204")).toBe(true);
    expect(canOpenPath(defaultRights("reception"), "/staff")).toBe(false);
    expect(canOpenPath(defaultRights("rh"), "/staff/shifts")).toBe(true);
    expect(canOpenPath(defaultRights("rh"), "/dashboard")).toBe(false);
    for (const role of ROLES) expect(canOpenPath(defaultRights(role), "/admin/accounts")).toBe(role === "admin" || role === "it");
    for (const path of ["/admin/access", "/admin/activity"]) {
      for (const role of ROLES) expect(canOpenPath(defaultRights(role), path)).toBe(role === "admin" || role === "it" || role === "gm");
    }
    // one « Configuration » page: services, fonctions and problems for IT and the admin; rooms and blocks are the admin's tabs
    for (const role of ROLES) expect(canOpenPath(defaultRights(role), "/admin/config")).toBe(role === "admin" || role === "it");
    expect(ROLES.filter((role) => can(defaultRights(role), "rooms.inventory"))).toEqual(["admin"]);
    // HR adds people but no longer edits the services
    expect(ROLES.filter((role) => can(defaultRights(role), "lists.manage"))).not.toContain("rh");
    for (const path of ["/dashboard", "/rooms", "/requests", "/staff", "/analytics"]) expect(canOpenPath(defaultRights("it"), path)).toBe(false);
  });

  it("gives each team role its own workspace, and its chef the service's planning", () => {
    expect(ROLES.filter((role) => canOpenPath(defaultRights(role), "/maintenance"))).toEqual(["maintenance", "admin"]);
    expect(ROLES.filter((role) => canOpenPath(defaultRights(role), "/housekeeping"))).toEqual(["housekeeping", "admin"]);
    for (const role of ["maintenance", "housekeeping"] as const) {
      const workspace = role === "maintenance" ? "/maintenance" : "/housekeeping";
      expect(navFor(defaultRights(role)).map((r) => r.path)).toEqual([workspace]);
      expect(navFor(defaultRights(role), true).map((r) => r.path)).toEqual(role === "maintenance" ? [workspace, "/maintenance/accounts", "/planning"] : [workspace, "/planning"]);
      for (const path of ["/dashboard", "/rooms", "/requests", "/staff", "/analytics", "/admin/accounts", "/admin/activity"]) expect(canOpenPath(defaultRights(role), path)).toBe(false);
    }
    expect(homeFor(defaultRights("maintenance"))).toBe("/maintenance");
    expect(homeFor(defaultRights("housekeeping"))).toBe("/housekeeping");
  });

  it("gives the basic role the page of its service when that service receives requests; the admin has every request already", () => {
    expect(navFor(defaultRights("staff"), true).map((r) => r.path)).toEqual(["/service", "/planning"]);
    expect(homeFor(defaultRights("staff"))).toBe("/service");
    expect(ROLES.filter((role) => canOpenPath(defaultRights(role), "/service"))).toEqual(["staff"]);
  });

  it("gives the basic role its messages and its calendar (its hours there), nothing else, in the other services", () => {
    const elsewhere = { ...defaultRights("staff"), capabilities: defaultRights("staff").capabilities.filter((c) => c !== "service.work") };
    expect(listed.filter((capability) => can(elsewhere, capability))).toEqual(["calendar.view", "messages.use"]);
    expect(navFor(elsewhere).map((r) => r.path)).toEqual([]);
    expect(barFor(elsewhere).map((r) => r.path)).toEqual(["/messages", "/calendar"]);
    expect(homeFor(elsewhere)).toBe("/calendar");
    expect(canOpenPath(elsewhere, "/planning")).toBe(false);
    for (const path of ["/dashboard", "/rooms", "/requests", "/staff", "/maintenance", "/housekeeping", "/analytics", "/admin/accounts"]) expect(canOpenPath(elsewhere, path)).toBe(false);
  });

  it("gives everyone their agenda; the planning to HR, management, IT and the admin, and to any chef de service", () => {
    for (const role of ROLES) expect(canOpenPath(defaultRights(role), "/calendar")).toBe(true);
    const everyService = ["rh", "gm", "it", "admin"];
    for (const role of ROLES) {
      expect(canOpenPath(defaultRights(role), "/planning")).toBe(everyService.includes(role));
      expect(navFor(defaultRights(role)).some((r) => r.path === "/planning")).toBe(everyService.includes(role));
      // a chef de service, whatever the access: their own service's planning
      expect(canOpenPath(defaultRights(role), "/planning", true)).toBe(true);
      expect(navFor(defaultRights(role), true).some((r) => r.path === "/planning")).toBe(true);
    }
    // HR plans every service; management and IT only read it
    expect(ROLES.filter((role) => can(defaultRights(role), "planning.edit"))).toEqual(["rh", "admin"]);
    // direction (gm, it, marketing, admin) leaves reminders for colleagues and manages every event,
    // as the database (reminders_insert, calendar_is_direction); HR is not direction
    const direction = ["gm", "it", "marketing", "admin"];
    expect(ROLES.filter((role) => can(defaultRights(role), "reminders.assign"))).toEqual(direction);
    expect(ROLES.filter((role) => can(defaultRights(role), "events.manage"))).toEqual(direction);
    expect(ROLES.filter((role) => can(defaultRights(role), "marketing.view"))).toEqual(direction);
    // nobody lands on the planning, nor on the calendar everyone has
    for (const role of ROLES) expect(homeFor(defaultRights(role))).not.toBe("/planning");
    for (const role of ROLES) expect(homeFor(defaultRights(role))).not.toBe("/calendar");
  });

  it("lists the editorial calendar for marketing alone, its home; direction may open it", () => {
    expect(homeFor(defaultRights("marketing"))).toBe("/marketing/calendar");
    expect(ROLES.filter((role) => navFor(defaultRights(role)).some((r) => r.path === "/marketing/calendar"))).toEqual(["marketing"]);
    expect(ROLES.filter((role) => canOpenPath(defaultRights(role), "/marketing/calendar")).sort()).toEqual(["admin", "gm", "it", "marketing"]);
  });

  it("links marketing, and no other role, to the review sites", () => {
    expect(ROLES.filter((role) => linksFor(defaultRights(role)).length > 0)).toEqual(["marketing"]);
    expect(linksFor(defaultRights("marketing")).map((l) => l.label)).toEqual(["Tripadvisor", "HolidayCheck"]);
  });

  it("gives everyone messaging, and the groups of every service to direction, HR and the admin", () => {
    for (const role of ROLES) expect(canOpenPath(defaultRights(role), "/messages/12")).toBe(true);
    expect(ROLES.filter((role) => can(defaultRights(role), "groups.manage")).sort()).toEqual(["admin", "gm", "rh"]);
    for (const role of ROLES) expect(homeFor(defaultRights(role))).not.toBe("/messages");
  });

  it("puts messages and the calendar in the top bar for everyone, never in the menu", () => {
    for (const role of ROLES) {
      expect(barFor(defaultRights(role)).map((r) => r.path)).toEqual(["/messages", "/calendar"]);
      const menu = navFor(defaultRights(role)).map((r) => r.path);
      expect(menu).not.toContain("/messages");
      expect(menu).not.toContain("/calendar");
    }
  });

  it("lets every account open its settings and password pages", () => {
    for (const role of ROLES) {
      expect(canOpenPath(defaultRights(role), "/settings")).toBe(true);
      expect(canOpenPath(defaultRights(role), "/account/password")).toBe(true);
    }
  });

  it("sends each role to a home page it can open, listed first in its menu", () => {
    expect(homeFor(defaultRights("reception"))).toBe("/dashboard");
    expect(homeFor(defaultRights("rh"))).toBe("/staff");
    expect(homeFor(defaultRights("it"))).toBe("/admin/accounts");
    for (const role of ROLES) {
      const menu = navFor(defaultRights(role)).map((r) => r.path);
      // the basic role has no menu: its home (the calendar) is in the top bar
      if (menu.length) expect(menu[0]).toBe(homeFor(defaultRights(role)));
      else expect(barFor(defaultRights(role)).map((r) => r.path)).toContain(homeFor(defaultRights(role)));
      for (const path of menu) expect(canOpenPath(defaultRights(role), path)).toBe(true);
    }
  });
});

describe("editable rights", () => {
  const editable = ROLES.filter((role) => role !== "admin");

  it("follow the stored rights, not the role", () => {
    const staffWithRooms = { role: "staff" as const, capabilities: [...defaultCapabilities("staff"), "rooms.view" as const] };
    expect(can(staffWithRooms, "rooms.view")).toBe(true);
    expect(canOpenPath(staffWithRooms, "/rooms/12")).toBe(true);
    expect(homeFor(staffWithRooms)).toBe("/rooms");
    expect(navFor(staffWithRooms).map((r) => r.path)).toEqual(["/rooms", "/service"]);
    const receptionWithout = { role: "reception" as const, capabilities: defaultCapabilities("reception").filter((c) => c !== "requests.delete") };
    expect(can(receptionWithout, "requests.delete")).toBe(false);
    // the admin has everything whatever is stored
    expect(can({ role: "admin", capabilities: [] }, "access.manage")).toBe(true);
  });

  it("keep access.manage for the admin alone", () => {
    expect(ADMIN_ONLY).toEqual(["access.manage"]);
    expect(isEditableCapability("access.manage")).toBe(false);
    for (const role of editable) expect(defaultCapabilities(role)).not.toContain("access.manage");
    expect(defaultCapabilities("admin")).toEqual(CAPABILITIES);
  });

  it("start from defaults that already have what each right needs", () => {
    for (const role of editable) {
      const rights = defaultCapabilities(role);
      for (const capability of rights) for (const need of REQUIRES[capability] ?? []) expect([role, capability, rights.includes(need)]).toEqual([role, capability, true]);
    }
  });

  it("add what a right needs, recursively, and nothing else", () => {
    expect(withRight([], "requests.dispatch")).toEqual(["requests.view", "requests.create", "requests.dispatch"]);
    expect(withRight([], "analytics.rooms")).toEqual(["rooms.view", "requests.view", "analytics.view", "analytics.rooms"]);
    expect(withRight(["calendar.view"], "events.manage")).toEqual(["calendar.view", "events.manage"]);
    expect(withRight([], "rooms.cleaning")).toEqual(["rooms.cleaning"]);
  });

  it("take away what needs a right, recursively, and nothing else", () => {
    const reception = defaultCapabilities("reception");
    const without = withoutRight(reception, "requests.view");
    for (const gone of ["requests.view", "requests.create", "requests.dispatch", "requests.acknowledge", "requests.resolve", "requests.edit", "requests.delete", "dashboard.view", "analytics.view"] as Capability[])
      expect(without).not.toContain(gone);
    expect(without).toEqual(["rooms.view", "rooms.stay", "rooms.headcount", "rooms.cleaning", "calendar.view", "messages.use"]);
    expect(withoutRight(["calendar.view", "events.manage"], "events.manage")).toEqual(["calendar.view"]);
  });

  it("are seeded in the database with exactly these defaults", () => {
    const sql = readFileSync(new URL("../supabase/migrations/20261207160000_role_capabilities.sql", import.meta.url), "utf8");
    const seeded = [...sql.matchAll(/^\s+\('([a-z]+)', '([a-z.]+)'\),?$/gm)].map(([, role, capability]) => `${role} ${capability}`);
    // then groups replaced channels: channels.manage taken from every role, groups.manage given
    const groups = readFileSync(new URL("../supabase/migrations/20261208130000_groups_replace_channels.sql", import.meta.url), "utf8");
    const dropped = [...groups.matchAll(/^delete from public\.role_capabilities where capability = '([a-z.]+)';$/gm)].map(([, capability]) => capability);
    // and the message history was given (20261209130000_message_history.sql)
    const history = readFileSync(new URL("../supabase/migrations/20261209130000_message_history.sql", import.meta.url), "utf8");
    const grant = /^select h\.id, v\.role, '([a-z.]+)'\nfrom public\.hotels h, \(values (.+)\) as v \(role\)$/m;
    // and « Défaut constaté » (20261211100000_report_fault.sql)
    const report = readFileSync(new URL("../supabase/migrations/20261211100000_report_fault.sql", import.meta.url), "utf8");
    // and one's own service's requests (20261222210000_one_chef_service_work.sql)
    const work = readFileSync(new URL("../supabase/migrations/20261222210000_one_chef_service_work.sql", import.meta.url), "utf8");
    const service = [...work.matchAll(/^select h\.id, '([a-z]+)', '([a-z.]+)' from public\.hotels h$/gm)].map(([, role, capability]) => `${role} ${capability}`);
    const given = [groups.match(grant), history.match(grant), report.match(grant)];
    expect(dropped).toEqual(["channels.manage"]);
    expect(given.map((g) => g?.[1])).toEqual(["groups.manage", "messages.history", "requests.report"]);
    const rows = [
      ...seeded.filter((row) => !dropped.includes(row.split(" ")[1])),
      ...service,
      ...given.flatMap((g) => [...g![2].matchAll(/'([a-z]+)'/g)].map(([, role]) => `${role} ${g![1]}`)),
    ];
    const expected = editable.flatMap((role) => defaultCapabilities(role).map((capability) => `${role} ${capability}`));
    expect(rows.sort()).toEqual(expected.sort());
  });
});

describe("afterSignIn", () => {
  it("returns to a page of this app, nothing else", () => {
    expect(afterSignIn("/meetings/12")).toBe("/meetings/12");
    expect(afterSignIn("/messages/8?m=3")).toBe("/messages/8?m=3");
    for (const bad of ["//evil.tn", "https://evil.tn", "/\\evil.tn", "/login", "/", "", null, 7]) expect(afterSignIn(bad)).toBeNull();
  });
});

describe("navSections", () => {
  const sections = (role: Role, chef = false) => navSections(navFor(defaultRights(role), chef).map((r) => ({ path: r.path, group: r.nav!.group }))).map((s) => [s.title ?? "", s.items.map((i) => i.path)]);
  it("titles the sections of a long menu, the home page's first and untitled", () => {
    expect(sections("admin")).toEqual([
      ["", ["/dashboard", "/rooms", "/reclamations", "/interventions", "/demandes", "/maintenance", "/housekeeping"]],
      ["Équipe", ["/staff", "/planning"]],
      ["Pilotage", ["/analytics"]],
      ["Administration", ["/admin/accounts", "/admin/config", "/admin/access", "/admin/activity"]],
    ]);
    expect(sections("rh")[0]).toEqual(["", ["/staff", "/planning"]]);
  });
  it("keeps a short menu one list", () => {
    expect(sections("housekeeping", true)).toEqual([["", ["/housekeeping", "/planning"]]]);
    expect(sections("staff")).toEqual([["", ["/service"]]]);
  });
});
