import { beforeEach, describe, expect, it, vi } from "vitest";

/**
 * The page guards on their own, without the proxy in front: what a page does with
 * no session, a temporary password, or a role that may not open it. The session's
 * claims are stubbed; redirect() throws as it does in Next.
 */

let claims: Record<string, unknown> | null = null;

vi.mock("server-only", () => ({}));
vi.mock("react", async (original) => ({ ...(await original<typeof import("react")>()), cache: <T>(fn: T) => fn }));
vi.mock("next/headers", () => ({ cookies: async () => ({}) }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Redirect(to);
  },
}));
vi.mock("@/utils/supabase/server", () => ({
  createClient: () => ({ auth: { getClaims: async () => ({ data: claims ? { claims } : null, error: null }) } }),
}));

class Redirect extends Error {
  constructor(readonly to: string) {
    super(`redirect ${to}`);
  }
}

const { requireRoute, requireSession } = await import("./session");

const signedIn = (role: string, mustChangePassword = false) => {
  claims = { sub: "u1", app_metadata: { role, username: "x.y", must_change_password: mustChangePassword } };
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
});

describe("page guards", () => {
  it("send a signed-out visitor to the login page", async () => {
    expect(await landing(requireSession)).toBe("/login");
    expect(await landing(() => requireRoute("/dashboard"))).toBe("/login");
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
});
