import type { Role } from "./roles";

const RULES = {
  "dashboard.view": ["reception", "gm"],
  "analytics.view": ["reception", "rh", "gm"],
  "analytics.rooms": ["rh", "gm"],
  "analytics.staff": ["rh"],

  "rooms.view": ["reception", "rh", "gm"],
  "rooms.stay": ["reception"],
  "rooms.headcount": ["reception"],
  "rooms.cleaning": ["reception", "rh", "gm", "housekeeping"],
  "rooms.service": ["housekeeping", "gm"],
  "rooms.inventory": [],

  "guests.checkin": ["reception"],

  "services.view": ["reception", "gm", "housekeeping"],
  "services.create": ["reception"],
  "services.prepare": ["housekeeping"],

  "floor_reports.view": ["reception", "gm", "housekeeping"],
  "floor_reports.write": ["housekeeping"],
  "lost_items.return": ["reception", "housekeeping"],

  "hotel.manage": [],

  "requests.view": ["reception", "rh", "gm"],
  "requests.create": ["reception", "rh", "gm"],
  "requests.dispatch": ["reception"],
  "requests.report": ["housekeeping"],
  "requests.acknowledge": ["reception"],
  "requests.resolve": ["reception", "gm"],
  "requests.edit": ["reception", "gm"],
  "requests.delete": ["reception", "gm"],

  "reviews.report": ["marketing"],

  "maintenance.work": ["maintenance"],
  "housekeeping.work": ["housekeeping"],
  "service.work": ["staff"],

  "calendar.view": ["reception", "rh", "gm", "maintenance", "housekeeping", "staff", "it", "marketing"],
  "reminders.assign": ["gm", "it", "marketing"],
  "events.manage": ["gm", "it", "marketing"],
  "marketing.view": ["gm", "it", "marketing"],

  "planning.view": ["rh", "gm", "it"],
  "planning.edit": ["rh"],

  "messages.use": ["reception", "rh", "gm", "maintenance", "housekeeping", "staff", "it", "marketing"],
  "groups.manage": ["gm", "rh"],
  "messages.history": ["gm", "rh"],

  "staff.manage": ["rh"],
  "accounts.manage": ["it"],
  "access.view": ["it", "gm"],
  "access.manage": [],
  "audit.view": ["it", "gm"],
  "lists.manage": ["it"],
} as const satisfies Record<string, readonly Exclude<Role, "admin">[]>;

export type Capability = keyof typeof RULES;

export const CAPABILITIES = Object.keys(RULES) as Capability[];

export const isCapability = (value: unknown): value is Capability => typeof value === "string" && Object.hasOwn(RULES, value);

export const ADMIN_ONLY: readonly Capability[] = ["access.manage"];

export interface Rights {
  role: Role;
  capabilities: readonly Capability[];
}

export function defaultCapabilities(role: Role): Capability[] {
  if (role === "admin") return [...CAPABILITIES];
  return CAPABILITIES.filter((c) => (RULES[c] as readonly Role[]).includes(role));
}

export const defaultRights = (role: Role): Rights => ({ role, capabilities: defaultCapabilities(role) });

export function can(rights: Rights | null | undefined, capability: Capability): boolean {
  if (!rights) return false;
  return rights.role === "admin" || rights.capabilities.includes(capability);
}
