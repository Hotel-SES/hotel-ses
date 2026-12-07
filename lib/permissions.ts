import type { Role } from "./roles";

/**
 * Who can do what: the single source for the proxy (lib/routes.ts), the pages, the
 * menus, the buttons and the server actions (deny(capability)). The admin has every
 * capability; the IT manager (it) looks after accounts and sees nothing of daily operations;
 * management (gm) reads who can do what and who did what, without changing accounts.
 * For the calendar, « direction » is admin, it, gm and marketing (events.manage). The database rules (supabase/migrations_accounts.sql) are a coarser
 * backstop of the same split.
 */
const RULES = {
  // pages
  "dashboard.view": ["reception", "gm"],
  "analytics.view": ["reception", "rh", "gm"],
  "analytics.rooms": ["gm"], // room patterns (rush hour, repeat problems)
  "analytics.staff": ["rh"], // headcount by service

  // rooms
  "rooms.view": ["reception", "rh", "gm"],
  "rooms.stay": ["reception"], // check-in / check-out
  "rooms.headcount": ["reception"],
  "rooms.cleaning": ["reception", "rh", "gm", "housekeeping"],
  "rooms.inventory": [], // add / renumber / delete rooms; how the plan draws corridors

  // the hotel's identity: name, description, city, country, logo (Paramètres › Hôtel)
  "hotel.manage": [],

  // requests
  "requests.view": ["reception", "rh", "gm"],
  "requests.create": ["reception", "rh", "gm"], // from a room, or a past incident
  "requests.dispatch": ["reception"], // front desk: « Créer la demande » everywhere
  "requests.acknowledge": ["reception"],
  "requests.resolve": ["reception", "gm"],
  "requests.edit": ["reception", "gm"],
  "requests.delete": ["reception", "gm"],

  // team workspaces: the requests of one's own service, to take in charge and resolve
  "maintenance.work": ["maintenance"],
  "housekeeping.work": ["housekeeping"],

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

  // messaging: everyone writes; channels are created by management and the IT manager
  "messages.use": ["reception", "rh", "gm", "maintenance", "housekeeping", "staff", "it", "marketing"],
  "channels.manage": ["gm", "it"],

  // people
  "staff.manage": ["rh"], // directory, shifts, absences
  "accounts.manage": ["it"], // sign-ins and access roles; only the admin touches an admin
  "access.view": ["it", "gm"], // the permissions table (lib/access.ts), read-only
  "audit.view": ["it", "gm"], // the activity log, read-only (the database lets gm read it too)
  "lists.manage": ["it"], // « Configuration »: services, fonctions (and the access each gives), problems, channels; also enforced by the database
} as const satisfies Record<string, readonly Exclude<Role, "admin">[]>;

export type Capability = keyof typeof RULES;

export function can(role: Role | null | undefined, capability: Capability): boolean {
  if (!role) return false;
  return role === "admin" || (RULES[capability] as readonly Role[]).includes(role);
}
