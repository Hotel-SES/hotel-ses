import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/utils/supabase/server";
import { isRole, type Role } from "@/lib/roles";
import { CAPABILITIES, can, isCapability, type Capability, type Rights } from "@/lib/permissions";
import { PASSWORD_PATH, SIGNED_OUT_PATH, canOpenPath, homeFor, routeFor } from "@/lib/routes";

export interface Session {
  userId: string;
  username: string;
  displayName: string;
  role: Role;
  /** What the role may do now (role_capabilities, set by the admin on « Droits d’accès »). */
  rights: Rights;
  mustChangePassword: boolean;
}

type AccountRow = { staff_id: number; role: string; username: string | null; full_name: string; department: string; is_supervisor: boolean; must_change_password: boolean };

/**
 * Who is signed in (getClaims checks the JWT signature) and their employee record,
 * read from the database (my_account) on every request: the role, service and team
 * lead flag of the record, not the copy in the session, so a change or a disabled
 * account applies at once. Null when signed out or the account is disabled.
 */
const readAccount = cache(async (): Promise<{ claims: { sub: string; user_metadata?: unknown }; account: AccountRow | null } | null> => {
  const supabase = createClient(await cookies());
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims) return null;
  const { data: rows, error: accountError } = await supabase.rpc("my_account");
  if (accountError) console.error("Failed to read the signed-in account:", accountError);
  return { claims, account: ((rows as AccountRow[] | null) ?? [])[0] ?? null };
});

/**
 * The signed-in account that may use the app, or null. Its rights are read with it, so
 * a change on « Droits d’accès » applies at the next page each person opens. Cached per request.
 */
export const getSession = cache(async (): Promise<Session | null> => {
  const read = await readAccount();
  const account = read?.account;
  if (!read || !account || !isRole(account.role)) return null;
  const username = account.username ?? "";
  return {
    userId: read.claims.sub,
    username,
    displayName: String((read.claims.user_metadata as Record<string, unknown> | undefined)?.display_name ?? username),
    role: account.role,
    rights: await readRights(createClient(await cookies()), account.role),
    mustChangePassword: account.must_change_password === true,
  };
});

/**
 * A role's capabilities, from role_capabilities (the database's rules read the same rows:
 * app_can). The admin has every one, never stored. A failed read gives none: the app
 * shows less rather than more than the database allows (it fails the same way).
 */
async function readRights(supabase: ReturnType<typeof createClient>, role: Role): Promise<Rights> {
  if (role === "admin") return { role, capabilities: CAPABILITIES };
  const { data, error } = await supabase.from("role_capabilities").select("capability").eq("role", role);
  if (error) console.error("Failed to read the role's rights:", error);
  const capabilities = (data ?? []).map((row) => row.capability).filter(isCapability);
  if (!capabilities.includes("service.work")) return { role, capabilities };
  // only in a service that receives requests and has no page of its own: the database decides
  const { data: service, error: serviceError } = await supabase.rpc("app_work_department");
  if (serviceError) console.error("Failed to read the service whose requests the account works on:", serviceError);
  return { role, capabilities: service ? capabilities : capabilities.filter((c) => c !== "service.work") };
}

export interface OwnStaff {
  id: number;
  fullName: string;
  /** The employee's service (department code). */
  department: string;
  /** A chef de service: plans their service; in a team, acts on behalf of its members. */
  isSupervisor: boolean;
}

/**
 * The employee record of the signed-in account (an account is an employee with a
 * sign-in), or null if it has none. Cached per request.
 */
export const getOwnStaff = cache(async (): Promise<OwnStaff | null> => {
  const account = (await readAccount())?.account;
  return account && isRole(account.role) ? { id: account.staff_id, fullName: account.full_name, department: account.department, isSupervisor: account.is_supervisor === true } : null;
});

/** The number of the signed-in account's employee record, or null. */
export const getOwnStaffId = async (): Promise<number | null> => (await getOwnStaff())?.id ?? null;

/**
 * A signed-in account that may use the app: the session, or a redirect to /login,
 * or to the password page while the password is still a temporary one. The proxy
 * does the same; this keeps each page safe on its own.
 */
export async function requireSession(): Promise<Session> {
  const session = await getSession();
  // still signed in, but the account is disabled or gone: its cookies are cleared first
  if (!session) redirect((await readAccount()) ? SIGNED_OUT_PATH : "/login");
  if (session.mustChangePassword) redirect(PASSWORD_PATH);
  return session;
}

/**
 * First line of every page in the app: requireSession, then a redirect to the role's
 * home when the role may not open `path`.
 */
export async function requireRoute(path: string): Promise<Session> {
  const session = await requireSession();
  const chef = routeFor(path)?.orChef === true && (await getOwnStaff())?.isSupervisor === true;
  if (!canOpenPath(session.rights, path, chef)) redirect(homeFor(session.rights));
  return session;
}

/** Standard refusal returned by a server action called without the right capability. */
export const NOT_ALLOWED = { success: false as const, error: "Action non autorisée pour votre compte." };

/**
 * First line of every server action: null when the caller has the capability (see
 * lib/permissions.ts), otherwise the refusal to return. Refused too while the
 * account still has a temporary password.
 *   const denied = await deny("requests.delete"); if (denied) return denied;
 */
export async function deny(capability: Capability): Promise<typeof NOT_ALLOWED | null> {
  const session = await getSession();
  if (!session || session.mustChangePassword) return NOT_ALLOWED;
  return can(session.rights, capability) ? null : NOT_ALLOWED;
}
