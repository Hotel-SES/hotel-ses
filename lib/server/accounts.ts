import "server-only";
import { createAdminClient } from "@/utils/supabase/admin";
import { isRole, type Role } from "@/lib/roles";

export interface Account {
  id: string;
  staff_id: number;
  username: string;
  display_name: string;
  role: Role;
  department: string;
  job: string;
  is_supervisor: boolean;
  is_active: boolean;
  awaits_approval: boolean;
  must_change_password: boolean;
  password_expires_at: string | null;
  last_sign_in_at: string | null;
}

export const ACCOUNT_COLUMNS = "id, user_id, username, full_name, app_role, department, role, is_active, must_change_password, is_supervisor, approval_requested_at";

export interface AccountRow {
  id: number;
  user_id: string;
  username: string;
  full_name: string;
  app_role: string;
  department: string;
  role: string;
  is_active: boolean;
  must_change_password: boolean;
  is_supervisor: boolean;
  approval_requested_at: string | null;
}

export function toAccount(row: AccountRow, lastSignIn: string | null, passwordExpiresAt: string | null = null): Account {
  return {
    id: row.user_id,
    staff_id: row.id,
    username: row.username,
    display_name: row.full_name,
    role: isRole(row.app_role) ? row.app_role : "reception",
    department: row.department,
    job: row.role,
    is_supervisor: row.is_supervisor === true,
    is_active: row.is_active,
    awaits_approval: row.approval_requested_at !== null,
    must_change_password: row.must_change_password,
    password_expires_at: row.must_change_password ? passwordExpiresAt : null,
    last_sign_in_at: lastSignIn,
  };
}

export async function loadAccounts(): Promise<Account[]> {
  const admin = createAdminClient();
  const [{ data: rows, error }, { data: users, error: usersError }] = await Promise.all([
    admin.from("staff").select(ACCOUNT_COLUMNS).not("user_id", "is", null).order("username"),
    admin.auth.admin.listUsers({ perPage: 1000 }),
  ]);
  if (error) throw new Error(`Could not load accounts: ${error.message}`);
  if (usersError) throw new Error(`Could not load sign-in history: ${usersError.message}`);
  const byId = new Map(users.users.map((u) => [u.id, u]));
  return ((rows ?? []) as AccountRow[]).map((row) => {
    const user = byId.get(row.user_id);
    const expiresAt = user?.app_metadata?.temporary_password_expires_at;
    return toAccount(row, user?.last_sign_in_at ?? null, typeof expiresAt === "string" ? expiresAt : null);
  });
}
