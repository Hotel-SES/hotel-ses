import { can, type Capability } from "./permissions";
import type { Role } from "./roles";

/**
 * The app's pages, one table: who may open each one (by capability) and how it
 * appears in the menu. Read by the proxy, the pages (requireRoute) and the shell.
 * Plain data (no React): the proxy imports it.
 */

export type NavIcon = "dashboard" | "rooms" | "requests" | "staff" | "analytics" | "accounts" | "inventory" | "access" | "activity" | "maintenance" | "housekeeping" | "calendar" | "messages" | "planning" | "lists";

export interface AppRoute {
  path: string;
  capability: Capability;
  /** False for a page everyone has but nobody works from (messages, the calendar): a role lands there only if it has nothing else (the calendar, then). */
  home?: false;
  /**
   * In the menu when set. `group: "admin"` puts it under « Administration », apart from
   * daily work. `bar: true` puts it in the top bar instead, as an icon beside the bell,
   * on every screen size: pages everyone has, reached from anywhere. `listedFor` lists
   * it only for the roles that have that capability too (others reach it by a link).
   */
  nav?: { label: string; shortLabel?: string; icon: NavIcon; badge?: "attention" | "open" | "messages" | "calendar"; group?: "admin"; bar?: true; listedFor?: Capability };
  /** Also open to a chef de service (staff.is_supervisor), whatever their role: the page shows their own service. */
  orChef?: true;
}

export const ROUTES: AppRoute[] = [
  { path: "/dashboard", capability: "dashboard.view", nav: { label: "Tableau de bord", shortLabel: "Accueil", icon: "dashboard" } },
  { path: "/rooms", capability: "rooms.view", nav: { label: "Chambres", icon: "rooms", badge: "attention" } },
  { path: "/requests", capability: "requests.view", nav: { label: "Demandes", icon: "requests", badge: "open" } },
  { path: "/maintenance", capability: "maintenance.work", nav: { label: "Maintenance", icon: "maintenance" } },
  { path: "/housekeeping", capability: "housekeeping.work", nav: { label: "Gouvernance", icon: "housekeeping" } },
  { path: "/staff", capability: "staff.manage", nav: { label: "Personnel", icon: "staff" } },
  { path: "/planning", capability: "planning.view", home: false, orChef: true, nav: { label: "Emploi du temps", icon: "planning" } },
  { path: "/messages", capability: "messages.use", home: false, nav: { label: "Messages", icon: "messages", badge: "messages", bar: true } },
  { path: "/calendar", capability: "calendar.view", home: false, nav: { label: "Calendrier", icon: "calendar", badge: "calendar", bar: true } },
  { path: "/analytics", capability: "analytics.view", nav: { label: "Analyses", icon: "analytics" } },
  { path: "/admin/accounts", capability: "accounts.manage", nav: { label: "Comptes", icon: "accounts", group: "admin" } },
  { path: "/admin/rooms", capability: "rooms.inventory", nav: { label: "Parc des chambres", shortLabel: "Parc", icon: "inventory", group: "admin" } },
  { path: "/admin/lists", capability: "lists.manage", nav: { label: "Listes", icon: "lists", group: "admin" } },
  { path: "/admin/access", capability: "access.view", nav: { label: "Droits d’accès", shortLabel: "Droits", icon: "access", group: "admin" } },
  { path: "/admin/activity", capability: "audit.view", nav: { label: "Journal d’activité", shortLabel: "Journal", icon: "activity", group: "admin" } },
];

/** Pages any signed-in account may open. */
export const ACCOUNT_PATHS = ["/settings", "/account"];
export const PASSWORD_PATH = "/account/password";

const under = (pathname: string, base: string) => pathname === base || pathname.startsWith(`${base}/`);

/** The route a path belongs to (longest matching prefix), or undefined. */
export function routeFor(pathname: string): AppRoute | undefined {
  return ROUTES.filter((r) => under(pathname, r.path)).sort((a, b) => b.path.length - a.path.length)[0];
}

/** Whether a role may open a route; `chef`: the person is a chef de service (staff.is_supervisor). */
const opens = (role: Role, route: AppRoute, chef: boolean) => can(role, route.capability) || (route.orChef === true && chef);

/**
 * Whether a signed-in role may open a path; unknown paths are left to Next (404).
 * The proxy knows only the role (the session), not whether the person is a chef: it
 * passes chef = true, and the page decides (requireRoute reads the employee record).
 */
export function canOpenPath(role: Role, pathname: string, chef = false): boolean {
  if (ACCOUNT_PATHS.some((p) => under(pathname, p))) return true;
  const route = routeFor(pathname);
  return route ? opens(role, route, chef) : true;
}

/** Where a role lands after signing in (and when it opens a page it may not). */
export function homeFor(role: Role): string {
  if (can(role, "dashboard.view")) return "/dashboard";
  if (can(role, "staff.manage")) return "/staff";
  if (can(role, "rooms.view")) return "/rooms";
  // a role with none of those (a team role, the IT manager): its first working page;
  // the basic role has no working page: its calendar (its hours and reminders) is its home
  const mine = ROUTES.filter((r) => can(role, r.capability));
  return (mine.find((r) => r.home !== false) ?? mine.find((r) => r.path === "/calendar") ?? mine[0])?.path ?? "/settings";
}

/**
 * The menu of a role (sidebar, phone tab bar): allowed pages in table order, its home
 * page first (RH lands on Personnel). Top-bar pages are not in it (barFor).
 */
export function navFor(role: Role, chef = false): AppRoute[] {
  const home = homeFor(role);
  const routes = ROUTES.filter((r) => r.nav && !r.nav.bar && opens(role, r, chef) && (!r.nav.listedFor || can(role, r.nav.listedFor)));
  return [...routes.filter((r) => r.path === home), ...routes.filter((r) => r.path !== home)];
}

/** The pages of a role shown in the top bar, beside the bell (messages, the calendar). */
export function barFor(role: Role): AppRoute[] {
  return ROUTES.filter((r) => r.nav?.bar && can(role, r.capability));
}
