import { departmentLabel } from "./format";
import type { Capability } from "./permissions";
import type { Role } from "./roles";

/**
 * The team workspaces: where the people who do the work see the requests of their
 * own service, take them in charge and resolve them, from a phone. One per service
 * with a role of its own; every other service that receives requests shares /service.
 * The database enforces the same (policy platform_work_reclamations).
 * Plain module: used by the pages, the server actions and the tests.
 */

export type WorkspaceId = "maintenance" | "housekeeping" | "service";

export interface Workspace {
  id: WorkspaceId;
  path: string;
  /** The service (department code) whose requests it works on. */
  department: string;
  capability: Capability;
  title: string;
  /** Housekeeping also moves the rooms' cleaning state. */
  rooms: boolean;
}

export const WORKSPACES: Record<Exclude<WorkspaceId, "service">, Workspace> = {
  maintenance: { id: "maintenance", path: "/maintenance", department: "TECHNICAL", capability: "maintenance.work", title: "Maintenance", rooms: false },
  housekeeping: { id: "housekeeping", path: "/housekeeping", department: "HOUSEKEEPING", capability: "housekeeping.work", title: "Gouvernance", rooms: true },
};

/** Where a fault found in a room goes (« Défaut constaté », requests.report); the database allows only this service. */
export const FAULT_SERVICE = "TECHNICAL";

/** The workspace that works on a service's requests; undefined for the reception, which works in /requests. */
export function workspaceForDepartment(department: string): Workspace | undefined {
  if (department === "RECEPTION") return undefined;
  return Object.values(WORKSPACES).find((w) => w.department === department) ?? { id: "service", path: "/service", department, capability: "service.work", title: departmentLabel(department), rooms: false };
}

/** The people a request can be done by, or for: the members of its service. */
export const isTeamMember = (person: { department: string }, workspace: Workspace) => person.department === workspace.department;

/**
 * Services whose chef manages the team's accounts (add a person, renew a password), and the
 * ordinary access of that team: the only one a chef gives or touches. Add a service here to
 * open it to its chef. Elsewhere HR and IT do it.
 */
const CHEF_ACCOUNTS: Partial<Record<string, Role>> = { TECHNICAL: "maintenance" };

/** The access this person may give in a service, or null when they do not manage its accounts. */
export function teamAccountRole(department: string, role: Role, me: { department: string; isSupervisor: boolean } | null): Role | null {
  const given = Object.hasOwn(CHEF_ACCOUNTS, department) ? CHEF_ACCOUNTS[department]! : null;
  return role === "admin" || (me?.isSupervisor === true && me.department === department) ? given : null;
}

/** Whether a member's password may be renewed from the team page: not one's own, not the chef's, not a wider access. */
export const mayRenewPassword = (member: { id: number; app_role: string | null; is_supervisor: boolean }, by: { role: Role; staffId: number | null }) =>
  member.id !== by.staffId && !member.is_supervisor && member.app_role === by.role;
