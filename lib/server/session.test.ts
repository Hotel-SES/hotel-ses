import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The page guards on their own, without the proxy in front: what a page does with
 * no session, a temporary password, or a role that may not open it. The session's
 * claims, the employee record (my_account) and the stored rights (role_capabilities)
 * are stubbed; redirect() throws as it does in Next.
 */

let claims: Record<string, unknown> | null = null;
/** The employee record the database gives for the signed-in account; null once disabled. */
let account: Record<string, unknown> | null = null;
/** role_capabilities: the defaults unless a test changes them. */
let stored: Record<string, string[]> = {};
/** app_work_department: the service whose requests the account works on. */
let workDepartment: string | null = null;

vi.mock("server-only", () => ({}));
vi.mock("react", async (original) => ({ ...(await original<typeof import("react")>()), cache: <T>(fn: T) => fn }));
vi.mock("next/headers", () => ({ cookies: async () => ({}) }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Redirect(to);
  },
}));
vi.mock("@/utils/supabase/server", () => ({
  createClient: () => ({
    auth: { getClaims: async () => ({ data: claims ? { claims } : null, error: null }) },
    rpc: async (name: string) => (name === "app_work_department" ? { data: workDepartment, error: null } : { data: account ? [account] : [], error: null }),
    from: () => ({ select: () => ({ eq: async (_column: string, role: string) => ({ data: (stored[role] ?? []).map((capability) => ({ capability })), error: null }) }) }),
  }),
}));

class Redirect extends Error {
  constructor(readonly to: string) {
    super(`redirect ${to}`);
  }
}

const { requireRoute, requireSession } = await import("./session");
const { defaultCapabilities } = await import("@/lib/permissions");
const { ROLES } = await import("@/lib/roles");

const signedIn = (role: string, mustChangePassword = false) => {
  // the session's copy says admin: only the employee record counts
  claims = { sub: "u1", app_metadata: { role: "admin", username: "x.y", must_change_password: false } };
  account = { staff_id: 1, role, username: "x.y", full_name: "X Y", department: "HOUSEKEEPING", is_supervisor: false, must_change_password: mustChangePassword };
};
const landing = async (guard: () => Promise<unknown>) => {
  try {
    await guard();
    return "opens";
  } catch (e) {
    if (e instanceof Redirect) return e.to;
    throw e;
  }
};

beforeEach(() => {
  claims = null;
  account = null;
  workDepartment = null;
  stored = Object.fromEntries(ROLES.map((role) => [role, defaultCapabilities(role)]));
});

describe("page guards", () => {
  it("send a signed-out visitor to the login page", async () => {
    expect(await landing(requireSession)).toBe("/login");
    expect(await landing(() => requireRoute("/dashboard"))).toBe("/login");
  });

  it("clear the cookies of a session whose account is disabled", async () => {
    signedIn("admin");
    account = null;
    expect(await landing(requireSession)).toBe("/signed-out");
    expect(await landing(() => requireRoute("/dashboard"))).toBe("/signed-out");
  });

  it("send an account with a temporary password to the password page, before any role check", async () => {
    signedIn("housekeeping", true);
    expect(await landing(requireSession)).toBe("/account/password");
    expect(await landing(() => requireRoute("/housekeeping"))).toBe("/account/password");
    expect(await landing(() => requireRoute("/admin/accounts"))).toBe("/account/password");
  });

  it("let a normal account through, and send it home from a page its role may not open", async () => {
    signedIn("housekeeping");
    expect(await landing(requireSession)).toBe("opens");
    expect(await landing(() => requireRoute("/housekeeping"))).toBe("opens");
    expect(await landing(() => requireRoute("/admin/accounts"))).toBe("/housekeeping");
  });

  it("open the service page only in a service that receives requests", async () => {
    signedIn("staff");
    expect(await landing(() => requireRoute("/service"))).toBe("/calendar");
    workDepartment = "SECURITY";
    expect(await landing(() => requireRoute("/service"))).toBe("opens");
  });

  it("follow the rights the admin set, not the role's defaults", async () => {
    signedIn("housekeeping");
    expect(await landing(() => requireRoute("/rooms"))).toBe("/housekeeping");
    stored.housekeeping = [...stored.housekeeping, "rooms.view"];
    expect(await landing(() => requireRoute("/rooms"))).toBe("opens");
    // its workspace taken away: home is now the rooms
    stored.housekeeping = stored.housekeeping.filter((c) => c !== "housekeeping.work");
    expect(await landing(() => requireRoute("/housekeeping"))).toBe("/rooms");
  });
});
