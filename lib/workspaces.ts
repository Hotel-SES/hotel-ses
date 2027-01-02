import { departmentLabel } from "./format";
import type { Capability } from "./permissions";
import type { Role } from "./roles";

export type WorkspaceId = "maintenance" | "housekeeping" | "service";

export interface Workspace {
  id: WorkspaceId;
  path: string;
  department: string;
  capability: Capability;
  title: string;
  rooms: boolean;
}

export const WORKSPACES: Record<Exclude<WorkspaceId, "service">, Workspace> = {
  maintenance: { id: "maintenance", path: "/maintenance", department: "TECHNICAL", capability: "maintenance.work", title: "Maintenance", rooms: false },
  housekeeping: { id: "housekeeping", path: "/housekeeping", department: "HOUSEKEEPING", capability: "housekeeping.work", title: "Gouvernance", rooms: true },
};

export const ROOMS_TAB_LINK = `${WORKSPACES.housekeeping.path}?onglet=chambres`;

export const FAULT_SERVICE = "TECHNICAL";

export function workspaceForDepartment(department: string): Workspace | undefined {
  if (department === "RECEPTION") return undefined;
  return Object.values(WORKSPACES).find((w) => w.department === department) ?? { id: "service", path: "/service", department, capability: "service.work", title: departmentLabel(department), rooms: false };
}

export const isTeamMember = (person: { department: string }, workspace: Workspace) => person.department === workspace.department;

const CHEF_ACCOUNTS: Partial<Record<string, Role>> = { TECHNICAL: "maintenance" };

export function teamAccountRole(department: string, role: Role, me: { department: string; isSupervisor: boolean } | null): Role | null {
  const given = Object.hasOwn(CHEF_ACCOUNTS, department) ? CHEF_ACCOUNTS[department]! : null;
  return role === "admin" || (me?.isSupervisor === true && me.department === department) ? given : null;
}

export const mayRenewPassword = (member: { id: number; app_role: string | null; is_supervisor: boolean }, by: { role: Role; staffId: number | null }) =>
  member.id !== by.staffId && !member.is_supervisor && member.app_role === by.role;
