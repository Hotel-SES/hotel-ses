/**
 * The hotel's own lists, managed on « Listes » by the IT manager and the admin:
 * - the problems of a request (lib/problems.ts), per service;
 * - the job titles (« Fonctions ») HR gives an employee (staff.role holds the code);
 * - which services receive requests (departments.receives_requests).
 * Labels always come from here: a row stores a code, never words.
 * Plain module: the server, the pages and the tests.
 */
import { byPosition, type ProblemItem } from "./problems";

/** One service of the hotel, as the request forms and « Listes » need it. */
export interface Service {
  code: string;
  name: string;
  receives_requests: boolean;
}

/** The columns the app reads (also the select string). */
export const SERVICE_COLUMNS = "code, name, receives_requests";

/** The service a new request starts on, when it receives requests (the one reception uses most). */
const PREFERRED_SERVICE = "TECHNICAL";

export interface ServiceCatalog {
  all: readonly Service[];
  /** "Service technique"; an unknown code through `fallback`. */
  name: (code: string) => string;
  /** The services a new request may go to, in order; `current` stays offered (an old request's). */
  options: (current?: string) => { value: string; label: string }[];
  /** The service a new request form starts on ("" when none receives requests). */
  first: () => string;
  /** Whether a new request may go to this service. */
  receives: (code: string) => boolean;
}

export function serviceCatalog(services: readonly Service[], fallback: (code: string) => string): ServiceCatalog {
  const names = new Map(services.map((s) => [s.code, s.name]));
  const receiving = services.filter((s) => s.receives_requests);
  const name = (code: string) => names.get(code) ?? fallback(code);
  return {
    all: services,
    name,
    options: (current) => {
      const options = receiving.map((s) => ({ value: s.code, label: s.name }));
      if (current && !options.some((o) => o.value === current)) options.push({ value: current, label: name(current) });
      return options;
    },
    first: () => (receiving.some((s) => s.code === PREFERRED_SERVICE) ? PREFERRED_SERVICE : (receiving[0]?.code ?? "")),
    receives: (code) => receiving.some((s) => s.code === code),
  };
}

/** Items of a list without services: job titles ('job'), blocks of the building ('block'). */
export type JobItem = ProblemItem;
export type BlockItem = ProblemItem;

export interface ItemCatalog {
  items: readonly JobItem[];
  /** "Réceptionniste"; an unknown code title-cased ("night_auditor" -> "Night auditor"). */
  label: (code: string) => string;
  /** The items offered, in order; `current` stays offered (an employee's archived job, a room's archived block). */
  options: (current?: string) => { value: string; label: string }[];
  /** Whether it may be given now (not archived). */
  offered: (code: string) => boolean;
  /** Its place in the list's order (archived and unknown ones last). */
  order: (code: string) => number;
}
export type JobCatalog = ItemCatalog;

export function jobCatalog(items: readonly JobItem[]): ItemCatalog {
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

/** The blocks of the building: same rules as the job titles. */
export const blockCatalog = jobCatalog;
