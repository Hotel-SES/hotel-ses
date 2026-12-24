import { describe, expect, it } from "vitest";
import { mayRenewPassword, teamAccountRole } from "./workspaces";

const chef = (department: string) => ({ department, isSupervisor: true });

describe("a chef managing the team's accounts", () => {
  it("is the chef of the service technique, for that service alone", () => {
    expect(teamAccountRole("TECHNICAL", "maintenance", chef("TECHNICAL"))).toBe("maintenance");
    expect(teamAccountRole("TECHNICAL", "maintenance", { department: "TECHNICAL", isSupervisor: false })).toBeNull();
    expect(teamAccountRole("HOUSEKEEPING", "maintenance", chef("TECHNICAL"))).toBeNull();
    expect(teamAccountRole("TECHNICAL", "housekeeping", chef("HOUSEKEEPING"))).toBeNull();
    expect(teamAccountRole("HOUSEKEEPING", "housekeeping", chef("HOUSEKEEPING"))).toBeNull();
    expect(teamAccountRole("TECHNICAL", "rh", null)).toBeNull();
    expect(teamAccountRole("constructor", "admin", null)).toBeNull();
  });
  it("is the admin too, in the same services", () => {
    expect(teamAccountRole("TECHNICAL", "admin", null)).toBe("maintenance");
    expect(teamAccountRole("HOUSEKEEPING", "admin", null)).toBeNull();
  });
  it("renews no password of oneself, a chef, or a wider access", () => {
    const by = { role: "maintenance", staffId: 1 } as const;
    const member = { id: 2, app_role: "maintenance", is_supervisor: false };
    expect(mayRenewPassword(member, by)).toBe(true);
    expect(mayRenewPassword({ ...member, id: 1 }, by)).toBe(false);
    expect(mayRenewPassword({ ...member, is_supervisor: true }, by)).toBe(false);
    for (const app_role of ["admin", "it", "rh", null]) expect(mayRenewPassword({ ...member, app_role }, by)).toBe(false);
  });
});
