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
  rights: Rights;
  mustChangePassword: boolean;
}

type AccountRow = { staff_id: number; role: string; username: string | null; full_name: string; department: string; is_supervisor: boolean; must_change_password: boolean };

const readAccount = cache(async (): Promise<{ claims: { sub: string; user_metadata?: unknown }; account: AccountRow | null } | null> => {
  const supabase = createClient(await cookies());
  const { data, error } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (error || !claims) return null;
  const { data: rows, error: accountError } = await supabase.rpc("my_account");
  if (accountError) console.error("Failed to read the signed-in account:", accountError);
  return { claims, account: ((rows as AccountRow[] | null) ?? [])[0] ?? null };
});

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

async function readRights(supabase: ReturnType<typeof createClient>, role: Role): Promise<Rights> {
  if (role === "admin") return { role, capabilities: CAPABILITIES };
  const { data, error } = await supabase.from("role_capabilities").select("capability").eq("role", role);
  if (error) console.error("Failed to read the role's rights:", error);
  const capabilities = (data ?? []).map((row) => row.capability).filter(isCapability);
  if (!capabilities.includes("service.work")) return { role, capabilities };
  const { data: service, error: serviceError } = await supabase.rpc("app_work_department");
  if (serviceError) console.error("Failed to read the service whose requests the account works on:", serviceError);
  return { role, capabilities: service ? capabilities : capabilities.filter((c) => c !== "service.work") };
}

export interface OwnStaff {
  id: number;
  fullName: string;
  department: string;
  isSupervisor: boolean;
}

export const getOwnStaff = cache(async (): Promise<OwnStaff | null> => {
  const account = (await readAccount())?.account;
  return account && isRole(account.role) ? { id: account.staff_id, fullName: account.full_name, department: account.department, isSupervisor: account.is_supervisor === true } : null;
});

export const getOwnStaffId = async (): Promise<number | null> => (await getOwnStaff())?.id ?? null;

export async function requireSession(): Promise<Session> {
  const session = await getSession();
  if (!session) redirect((await readAccount()) ? SIGNED_OUT_PATH : "/login");
  if (session.mustChangePassword) redirect(PASSWORD_PATH);
  return session;
}

export async function requireRoute(path: string): Promise<Session> {
  const session = await requireSession();
  const chef = routeFor(path)?.orChef === true && (await getOwnStaff())?.isSupervisor === true;
  if (!canOpenPath(session.rights, path, chef)) redirect(homeFor(session.rights));
  return session;
}

export const NOT_ALLOWED = { success: false as const, error: "Action non autorisée pour votre compte." };

export async function deny(capability: Capability): Promise<typeof NOT_ALLOWED | null> {
  const session = await getSession();
  if (!session || session.mustChangePassword) return NOT_ALLOWED;
  return can(session.rights, capability) ? null : NOT_ALLOWED;
}
