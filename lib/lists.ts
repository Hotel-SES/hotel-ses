/**
 * The hotel's own lists, managed on « Configuration » by the IT manager and the admin:
 * - the services (departments): names, which receive requests, archived ones;
 * - the fonctions HR gives an employee (staff.role holds the code): each belongs to one
 *   service and gives its holders an access (lib/roles.ts);
 * - the problems of a request (lib/problems.ts), per service;
 * - the blocks of the building.
 * Labels always come from here: a row stores a code, never words.
 * Plain module: the server, the pages and the tests.
 */
import { byPosition, type ProblemItem } from "./problems";
import { isRole, type Role } from "./roles";

/** One service of the hotel, as the request forms and « Configuration » need it. */
export interface Service {
  id: number;
  code: string;
  name: string;
  receives_requests: boolean;
  /** No longer offered (staff and requests that name it keep it). */
  archived_at: string | null;
  /** Used by the app's code (team workspaces, requests): renamed, never archived. */
  system: boolean;
}

/** The columns the app reads (also the select string). */
export const SERVICE_COLUMNS = "id, code, name, receives_requests, archived_at, system";

/** The service a new request starts on, when it receives requests (the one reception uses most). */
const PREFERRED_SERVICE = "TECHNICAL";

export interface ServiceCatalog {
  all: readonly Service[];
  /** "Service technique"; an unknown code through `fallback`. */
  name: (code: string) => string;
  /** The services a new request may go to, in order; `current` stays offered (an old request's). */
  options: (current?: string) => { value: string; label: string }[];
  /** The open services an employee may be in, in order; `current` stays offered (an archived one). */
  staffOptions: (current?: string) => { value: string; label: string }[];
  /** The service a new request form starts on ("" when none receives requests). */
  first: () => string;
  /** Whether a new request may go to this service. */
  receives: (code: string) => boolean;
}

export function serviceCatalog(services: readonly Service[], fallback: (code: string) => string): ServiceCatalog {
  const names = new Map(services.map((s) => [s.code, s.name]));
  const receiving = services.filter((s) => s.receives_requests && !s.archived_at);
  const open = services.filter((s) => !s.archived_at);
  const name = (code: string) => names.get(code) ?? fallback(code);
  const keep = (options: { value: string; label: string }[], current?: string) => {
    if (current && !options.some((o) => o.value === current)) options.push({ value: current, label: name(current) });
    return options;
  };
  return {
    all: services,
    name,
    options: (current) => keep(receiving.map((s) => ({ value: s.code, label: s.name })), current),
    staffOptions: (current) => keep(open.map((s) => ({ value: s.code, label: s.name })), current),
    first: () => (receiving.some((s) => s.code === PREFERRED_SERVICE) ? PREFERRED_SERVICE : (receiving[0]?.code ?? "")),
    receives: (code) => receiving.some((s) => s.code === code),
  };
}

/** A fonction: its service (`department`, always set) and the access it gives. */
export interface JobItem extends ProblemItem {
  access_role: string | null;
  /** « Administrateur »: never renamed, moved, archived or given another access. */
  locked: boolean;
}
/** The columns of a fonction the app reads (also the select string). */
export const JOB_COLUMNS = "id, department, code, label, position, archived_at, access_role, locked";

/** A block of the building. */
export type BlockItem = ProblemItem;

/** A channel of marketing events (Instagram, Presse…). */
export type ChannelItem = ProblemItem;

export interface ItemCatalog {
  items: readonly ProblemItem[];
  /** "Réceptionniste"; an unknown code title-cased ("night_auditor" -> "Night auditor"). */
  label: (code: string) => string;
  /** The items offered, in order; `current` stays offered (an employee's archived job, a room's archived block). */
  options: (current?: string) => { value: string; label: string }[];
  /** Whether it may be given now (not archived). */
  offered: (code: string) => boolean;
  /** Its place in the list's order (archived and unknown ones last). */
  order: (code: string) => number;
}
export interface JobCatalog extends ItemCatalog {
  items: readonly JobItem[];
  /** The fonctions of one service, in order; `current` stays offered (an employee's archived or moved one). */
  of: (department: string, current?: string) => { value: string; label: string }[];
  /** The access a fonction gives; null for an unknown one. */
  access: (code: string) => Role | null;
  /** The service a fonction belongs to; null for an unknown one. */
  service: (code: string) => string | null;
}

export function jobCatalog(items: readonly JobItem[]): JobCatalog {
  const base = itemCatalog(items);
  const byCode = new Map(items.map((i) => [i.code, i]));
  const active = items.filter((i) => !i.archived_at).sort(byPosition);
  return {
    ...base,
    items,
    of: (department, current) => {
      const options = active.filter((i) => i.department === department).map((i) => ({ value: i.code, label: i.label }));
      if (current && !options.some((o) => o.value === current)) options.push({ value: current, label: base.label(current) });
      return options;
    },
    access: (code) => {
      const role = byCode.get(code)?.access_role;
      return isRole(role) ? role : null;
    },
    service: (code) => byCode.get(code)?.department ?? null,
  };
}

function itemCatalog(items: readonly ProblemItem[]): ItemCatalog {
  const labels = new Map(items.map((i) => [i.code, i.label]));
  const active = items.filter((i) => !i.archived_at).sort(byPosition);
  const label = (code: string) => {
    const known = labels.get(code);
    if (known) return known;
    const words = code.replace(/_/g, " ");
    return words.charAt(0).toUpperCase() + words.slice(1);
  };
  return {
    items,
    label,
    options: (current) => {
      const options = active.map((i) => ({ value: i.code, label: i.label }));
      if (current && !options.some((o) => o.value === current)) options.push({ value: current, label: label(current) });
      return options;
    },
    offered: (code) => active.some((i) => i.code === code),
    order: (code) => {
      const n = active.findIndex((i) => i.code === code);
      return n < 0 ? Number.MAX_SAFE_INTEGER : n;
    },
  };
}

/** The blocks of the building: labels, order and choices. */
export const blockCatalog = itemCatalog;
