import type { Capability } from "./permissions";

/**
 * The team workspaces: where the people who do the work see the requests of their
 * own service, take them in charge and resolve them, from a phone. One per service
 * that works this way; the database enforces the same pairing of role and service
 * (supabase/migrations/20261130190000_team_workspaces.sql).
 * Plain module: used by the pages, the server actions and the tests.
 */

export type WorkspaceId = "maintenance" | "housekeeping";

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

export const WORKSPACES: Record<WorkspaceId, Workspace> = {
  maintenance: { id: "maintenance", path: "/maintenance", department: "TECHNICAL", capability: "maintenance.work", title: "Maintenance", rooms: false },
  housekeeping: { id: "housekeeping", path: "/housekeeping", department: "HOUSEKEEPING", capability: "housekeeping.work", title: "Gouvernance", rooms: true },
};

/** The workspace that works on a service's requests, or undefined (reception handles the others). */
/** Where a fault found in a room goes (« Défaut constaté », requests.report); the database allows only this service. */
export const FAULT_SERVICE = "TECHNICAL";

export const workspaceForDepartment = (department: string): Workspace | undefined => Object.values(WORKSPACES).find((w) => w.department === department);

/** The people a request can be done by, or for: the members of its service. */
export const isTeamMember = (person: { department: string }, workspace: Workspace) => person.department === workspace.department;
