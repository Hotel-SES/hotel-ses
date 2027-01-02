import { can, type Capability, type Rights } from "./permissions";
import type { RequestKind } from "./request-kinds";
import type { Role } from "./roles";

export type NavIcon = "dashboard" | "rooms" | RequestKind | "staff" | "analytics" | "accounts" | "inventory" | "access" | "activity" | "maintenance" | "housekeeping" | "service" | "calendar" | "messages" | "planning" | "lists" | "editorial" | "history" | "arrivals" | "guestServices" | "floorReport" | "lostItems";

export type NavGroup = "marketing" | "work" | "team" | "insight" | "admin";
const NAV_GROUPS: readonly { id: NavGroup; title: string }[] = [
  { id: "marketing", title: "Marketing" },
  { id: "work", title: "Exploitation" },
  { id: "team", title: "Équipe" },
  { id: "insight", title: "Pilotage" },
  { id: "admin", title: "Administration" },
];
const SECTIONED_FROM = 5;

export interface AppRoute {
  path: string;
  capability: Capability;
  orCan?: readonly Capability[];
  home?: false;
  nav?: { label: string; shortLabel?: string; icon: NavIcon; badge?: "attention" | "arrivals" | "guestServices" | "floorReport" | RequestKind | "messages" | "calendar"; group?: NavGroup; bar?: true; listedFor?: Capability; role?: Role; forChef?: true };
  title?: string;
  orChef?: true;
  ownService?: true;
}

export const ROUTES: AppRoute[] = [
  { path: "/dashboard", capability: "dashboard.view", nav: { label: "Tableau de bord", shortLabel: "Accueil", icon: "dashboard" } },
  { path: "/rooms", capability: "rooms.view", nav: { label: "Chambres", icon: "rooms", badge: "attention" } },
  { path: "/arrivals", capability: "guests.checkin", home: false, nav: { label: "Arrivées", icon: "arrivals", badge: "arrivals" } },
  { path: "/reclamations", capability: "requests.view", nav: { label: "Réclamations", icon: "complaint", badge: "complaint" } },
  { path: "/interventions", capability: "requests.view", nav: { label: "Interventions", icon: "intervention", badge: "intervention" } },
  { path: "/demandes", capability: "requests.view", nav: { label: "Demandes", icon: "demand", badge: "demand" } },
  { path: "/services-clients", capability: "services.view", home: false, nav: { label: "Services clients", shortLabel: "Services", icon: "guestServices", badge: "guestServices" } },
  { path: "/rapport-etages", capability: "floor_reports.view", home: false, nav: { label: "Rapport étages", shortLabel: "Rapport", icon: "floorReport", badge: "floorReport" } },
  { path: "/objets-trouves", capability: "floor_reports.view", home: false, nav: { label: "Objets trouvés", shortLabel: "Objets", icon: "lostItems" } },
  { path: "/requests", capability: "requests.view", title: "À suivre" },
  { path: "/maintenance", capability: "maintenance.work", nav: { label: "Maintenance", icon: "maintenance" } },
  { path: "/housekeeping", capability: "housekeeping.work", nav: { label: "Gouvernance", icon: "housekeeping" } },
  { path: "/service", capability: "service.work", ownService: true, nav: { label: "Mon service", icon: "service" } },
  { path: "/analytics", capability: "analytics.view", nav: { label: "Analyses", icon: "analytics", group: "insight" } },
  { path: "/historique", capability: "requests.view", orCan: ["maintenance.work", "housekeeping.work", "service.work"], home: false, nav: { label: "Historique", icon: "history", group: "insight" } },
  { path: "/maintenance/accounts", capability: "maintenance.work", home: false, nav: { label: "Comptes de l’équipe", icon: "accounts", group: "team", forChef: true } },
  { path: "/staff", capability: "staff.manage", nav: { label: "Personnel", icon: "staff", group: "team" } },
  { path: "/planning", capability: "planning.view", home: false, orChef: true, nav: { label: "Emploi du temps", icon: "planning", group: "team" } },
  { path: "/messages", capability: "messages.use", home: false, nav: { label: "Messages", icon: "messages", badge: "messages", bar: true } },
  { path: "/meetings", capability: "messages.use", home: false },
  { path: "/calendar", capability: "calendar.view", home: false, nav: { label: "Calendrier", icon: "calendar", badge: "calendar", bar: true } },
  { path: "/admin/accounts", capability: "accounts.manage", nav: { label: "Comptes", icon: "accounts", group: "admin" } },
  { path: "/admin/config", capability: "lists.manage", nav: { label: "Configuration", shortLabel: "Config.", icon: "lists", group: "admin" } },
  { path: "/admin/access", capability: "access.view", nav: { label: "Droits d’accès", shortLabel: "Droits", icon: "access", group: "admin" } },
  { path: "/marketing/calendar", capability: "marketing.view", nav: { label: "Calendrier éditorial", shortLabel: "Éditorial", icon: "editorial", group: "marketing", role: "marketing" } },
  { path: "/marketing/reviews", capability: "reviews.report", home: false, title: "Avis clients" },
  { path: "/admin/activity", capability: "audit.view", nav: { label: "Journal d’activité", shortLabel: "Journal", icon: "activity", group: "admin" } },
];

export const ACCOUNT_PATHS = ["/settings", "/account"];
export const PASSWORD_PATH = "/account/password";
export const SIGNED_OUT_PATH = "/signed-out";

const under = (pathname: string, base: string) => pathname === base || pathname.startsWith(`${base}/`);

export function routeFor(pathname: string): AppRoute | undefined {
  return ROUTES.filter((r) => under(pathname, r.path)).sort((a, b) => b.path.length - a.path.length)[0];
}

export function pageOf(pathname: string, pages: readonly string[]): string | undefined {
  const parts = pathname.split("/");
  const fits = (page: string) => {
    const names = page.split("/");
    return names.length === parts.length && names.every((name, i) => name === parts[i] || (name.startsWith("[") && parts[i] !== ""));
  };
  return pages.find((page) => page === pathname) ?? pages.find(fits);
}

const opens = (rights: Rights, route: AppRoute, chef: boolean) =>
  !(route.ownService && rights.role === "admin") && (can(rights, route.capability) || route.orCan?.some((c) => can(rights, c)) === true || (route.orChef === true && chef));

export function canOpenPath(rights: Rights, pathname: string, chef = false): boolean {
  if (ACCOUNT_PATHS.some((p) => under(pathname, p))) return true;
  const route = routeFor(pathname);
  return route ? opens(rights, route, chef) : true;
}

export function homeFor(rights: Rights): string {
  if (can(rights, "dashboard.view")) return "/dashboard";
  if (can(rights, "staff.manage")) return "/staff";
  if (can(rights, "rooms.view")) return "/rooms";
  const mine = ROUTES.filter((r) => can(rights, r.capability));
  return (mine.find((r) => r.home !== false) ?? mine.find((r) => r.path === "/calendar") ?? mine[0])?.path ?? "/settings";
}

export function navFor(rights: Rights, chef = false): AppRoute[] {
  const home = homeFor(rights);
  const routes = ROUTES.filter((r) => r.nav && !r.nav.bar && opens(rights, r, chef) && (!r.nav.listedFor || can(rights, r.nav.listedFor)) && (!r.nav.role || r.nav.role === rights.role) && (!r.nav.forChef || chef));
  return [...routes.filter((r) => r.path === home), ...routes.filter((r) => r.path !== home)];
}

export function navSections<T extends { group?: NavGroup }>(menu: readonly T[]): { title?: string; items: T[] }[] {
  if (menu.length < SECTIONED_FROM) return menu.length ? [{ items: [...menu] }] : [];
  const groupOf = (item: T) => item.group ?? "work";
  const first = groupOf(menu[0]);
  const order = [first, ...NAV_GROUPS.map((g) => g.id).filter((id) => id !== first)];
  return order
    .map((id, i) => ({ title: i === 0 ? undefined : NAV_GROUPS.find((g) => g.id === id)!.title, items: menu.filter((item) => groupOf(item) === id) }))
    .filter((section) => section.items.length > 0);
}

const REVIEW_LINKS = [
  { href: "https://www.tripadvisor.com/Owners", label: "Tripadvisor" },
  { href: "https://business.holidaycheck.com/", label: "HolidayCheck" },
] as const;

export const linksFor = (rights: Rights) => (can(rights, "reviews.report") ? REVIEW_LINKS : []);

export function barFor(rights: Rights): AppRoute[] {
  return ROUTES.filter((r) => r.nav?.bar && can(rights, r.capability));
}

export function afterSignIn(next: unknown): string | null {
  if (typeof next !== "string" || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return null;
  const path = next.split(/[?#]/)[0];
  return path === "/login" || path === "/" ? null : next;
}
