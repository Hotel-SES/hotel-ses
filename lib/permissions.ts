import type { Role } from "./roles";

/**
 * Who can do what. The rights of each access role live in the database
 * (role_capabilities), edited by the admin on « Droits d’accès »; the database's own
 * rules read the same rows (app_can). RULES below are the defaults: what each role had
 * before anyone changed it, the seed of role_capabilities and « Rétablir les valeurs
 * par défaut ». The admin has every capability, always; it is never stored.
 * By default the IT manager (it) looks after accounts and sees nothing of daily operations;
 * management (gm) reads who can do what and who did what, without changing accounts.
 * For the calendar, « direction » is admin, it, gm and marketing (events.manage).
 */
const RULES = {
  // pages
  "dashboard.view": ["reception", "gm"],
  "analytics.view": ["reception", "rh", "gm"],
  "analytics.rooms": ["rh", "gm"], // the « Chambres » tab: occupancy, rooms that keep having problems, demandes
  "analytics.staff": ["rh"], // headcount by service

  // rooms
  "rooms.view": ["reception", "rh", "gm"],
  "rooms.stay": ["reception"], // check-in / check-out
  "rooms.headcount": ["reception"],
  "rooms.cleaning": ["reception", "rh", "gm", "housekeeping"],
  "rooms.service": ["housekeeping", "gm"], // out of service (with an intervention), and back
  "rooms.inventory": [], // add / renumber / delete rooms; how the plan draws corridors

  // the hotel's identity: name, description, city, country, logo (Paramètres › Hôtel)
  "hotel.manage": [],

  // requests
  "requests.view": ["reception", "rh", "gm"],
  "requests.create": ["reception", "rh", "gm"], // from a room, or a past incident
  "requests.dispatch": ["reception"], // front desk: « Nouvelle requête » everywhere
  "requests.report": ["housekeeping"], // « Défaut constaté »: a fault found in a room, to the service technique (lib/workspaces.ts FAULT_SERVICE)
  "requests.acknowledge": ["reception"],
  "requests.resolve": ["reception", "gm"],
  "requests.edit": ["reception", "gm"],
  "requests.delete": ["reception", "gm"],

  // a problem read in a guest review, noted as a réclamation; follows those (/marketing/reviews)
  "reviews.report": ["marketing"],

  // team workspaces: the requests of one's own service, to take in charge and resolve
  "maintenance.work": ["maintenance"],
  "housekeeping.work": ["housekeeping"],
  "service.work": ["staff"], // any other service that receives requests (lib/server/session.ts drops it elsewhere)

  // calendar: everyone's agenda (meetings, reminders, their own or left by a colleague)
  "calendar.view": ["reception", "rh", "gm", "maintenance", "housekeeping", "staff", "it", "marketing"],
  // leaving a reminder in a colleague's agenda: direction (also checked by the database)
  "reminders.assign": ["gm", "it", "marketing"],
  // shared events (lib/events.ts): direction creates and changes every event on every
  // layer; a chef de service creates on their own service and changes only their own
  // (also checked by the database: calendar_layer_writable, calendar_can_edit)
  "events.manage": ["gm", "it", "marketing"],
  // the marketing layer of the calendar (the people concerned by an event see it too)
  "marketing.view": ["gm", "it", "marketing"],

  // planning (work time), one per service: these roles see every service; a chef de
  // service (staff.is_supervisor, any role) sees and plans their own (lib/routes.ts
  // orChef, app/schedule-actions.ts). Everyone else sees their own hours in their calendar.
  "planning.view": ["rh", "gm", "it"],
  "planning.edit": ["rh"], // every service's hours, dated days and absences

  // messaging: everyone writes in their conversations. Groups are managed (created,
  // people added and removed) by direction and HR, for every service; a chef de service
  // (staff.is_supervisor) manages their own service's groups, with its people only
  // (lib/messages.ts groupRights; also enforced by the database: group_people_check)
  "messages.use": ["reception", "rh", "gm", "maintenance", "housekeeping", "staff", "it", "marketing"],
  "groups.manage": ["gm", "rh"],
  // what an edited or deleted message said, in the conversations one may read (message_revisions)
  "messages.history": ["gm", "rh"],

  // people
  "staff.manage": ["rh"], // directory, shifts, absences
  "accounts.manage": ["it"], // sign-ins and access roles; only the admin touches an admin
  "access.view": ["it", "gm"], // the permissions table (lib/access.ts), read-only
  "access.manage": [], // change what each role may do: the admin alone (ADMIN_ONLY)
  "audit.view": ["it", "gm"], // the activity log, read-only (the database lets gm read it too)
  "lists.manage": ["it"], // « Configuration »: services, fonctions (and the access each gives), problems, channels; also enforced by the database
} as const satisfies Record<string, readonly Exclude<Role, "admin">[]>;

export type Capability = keyof typeof RULES;

/** Every capability, in the order of RULES. */
export const CAPABILITIES = Object.keys(RULES) as Capability[];

export const isCapability = (value: unknown): value is Capability => typeof value === "string" && Object.hasOwn(RULES, value);

/** Capabilities only the admin holds: never given to another role, not even on « Droits d’accès ». */
export const ADMIN_ONLY: readonly Capability[] = ["access.manage"];

/**
 * What one signed-in account may do: its role and the capabilities that role has now
 * (read per request, lib/server/session.ts getRights). Plain data: it goes from the
 * server to the browser as is (components/app/RightsProvider.tsx).
 */
export interface Rights {
  role: Role;
  capabilities: readonly Capability[];
}

/** A role's capabilities before anyone changed them. */
export function defaultCapabilities(role: Role): Capability[] {
  if (role === "admin") return [...CAPABILITIES];
  return CAPABILITIES.filter((c) => (RULES[c] as readonly Role[]).includes(role));
}

export const defaultRights = (role: Role): Rights => ({ role, capabilities: defaultCapabilities(role) });

export function can(rights: Rights | null | undefined, capability: Capability): boolean {
  if (!rights) return false;
  return rights.role === "admin" || rights.capabilities.includes(capability);
}
