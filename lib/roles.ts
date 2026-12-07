/**
 * Account roles. A role decides which pages and actions an account has (see
 * lib/permissions.ts); maintenance and housekeeping are the team roles, each working
 * on the requests of its own service (lib/workspaces.ts); marketing works on the marketing
 * layer of the calendar and is part of direction for events; staff is the basic role every
 * other employee has (their own calendar); it is stored in the signed session (app_metadata.role).
 * Plain module: used by the proxy, server pages and client components.
 */

export const ROLES = ["reception", "rh", "gm", "maintenance", "housekeeping", "staff", "it", "marketing", "admin"] as const;
export type Role = (typeof ROLES)[number];

export const isRole = (value: unknown): value is Role => typeof value === "string" && (ROLES as readonly string[]).includes(value);

/** Role for people (account lists, settings). */
export const ROLE_LABEL: Record<Role, string> = {
  reception: "Accès réception",
  rh: "Accès RH",
  gm: "Accès direction",
  maintenance: "Accès technique",
  housekeeping: "Accès gouvernance",
  staff: "Accès employé",
  it: "Accès informatique",
  marketing: "Accès marketing",
  admin: "Administrateur",
};

/** Short code shown with the brand in the shell, and its accent. */
export const ROLE_BADGE: Record<Role, { code: string; tone: "muted" | "success" | "special" }> = {
  reception: { code: "Réception", tone: "muted" },
  rh: { code: "RH", tone: "success" },
  gm: { code: "Direction", tone: "muted" },
  maintenance: { code: "Technique", tone: "muted" },
  housekeeping: { code: "Gouvernance", tone: "muted" },
  staff: { code: "Employé", tone: "muted" },
  it: { code: "IT", tone: "special" },
  marketing: { code: "Marketing", tone: "success" },
  admin: { code: "Admin", tone: "special" },
};
