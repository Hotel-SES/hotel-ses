import { departmentLabel } from "./format";
import type { Capability } from "./permissions";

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
