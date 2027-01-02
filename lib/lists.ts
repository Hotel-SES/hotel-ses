import { byPosition, type ProblemItem } from "./problems";
import { isRole, type Role } from "./roles";

export interface Service {
  id: number;
  code: string;
  name: string;
  receives_requests: boolean;
  archived_at: string | null;
  system: boolean;
}

export const SERVICE_COLUMNS = "id, code, name, receives_requests, archived_at, system";

const PREFERRED_SERVICE = "TECHNICAL";

export interface ServiceCatalog {
  all: readonly Service[];
  name: (code: string) => string;
  options: (current?: string) => { value: string; label: string }[];
  staffOptions: (current?: string) => { value: string; label: string }[];
  first: () => string;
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

export interface JobItem extends ProblemItem {
  access_role: string | null;
  locked: boolean;
}
export const JOB_COLUMNS = "id, department, code, label, position, archived_at, access_role, locked";

export type BlockItem = ProblemItem;

export type ChannelItem = ProblemItem;

export type GuestServiceItem = ProblemItem;

export interface ItemCatalog {
  items: readonly ProblemItem[];
  label: (code: string) => string;
  options: (current?: string) => { value: string; label: string }[];
  offered: (code: string) => boolean;
  order: (code: string) => number;
}
export interface JobCatalog extends ItemCatalog {
  items: readonly JobItem[];
  of: (department: string, current?: string) => { value: string; label: string }[];
  access: (code: string) => Role | null;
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

export const blockCatalog = itemCatalog;

export const guestServiceCatalog = itemCatalog;
