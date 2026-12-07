import { can, type Capability, type Rights } from "./permissions";

/**
 * The app's pages, one table: who may open each one (by capability) and how it
 * appears in the menu. Read by the proxy, the pages (requireRoute) and the shell.
 * Plain data (no React). Who may open what follows the rights of the signed-in
 * account (lib/permissions.ts Rights), read per request.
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
  { path: "/planning", capability: "planning.view", home: false, orChef: true, nav: { label: "Emploi du temps", shortLabel: "Planning", icon: "planning" } },
  { path: "/messages", capability: "messages.use", home: false, nav: { label: "Messages", icon: "messages", badge: "messages", bar: true } },
  { path: "/calendar", capability: "calendar.view", home: false, nav: { label: "Calendrier", icon: "calendar", badge: "calendar", bar: true } },
  { path: "/analytics", capability: "analytics.view", nav: { label: "Analyses", icon: "analytics" } },
  { path: "/admin/accounts", capability: "accounts.manage", nav: { label: "Comptes", icon: "accounts", group: "admin" } },
  // rooms and blocks (rooms.inventory: the admin) are tabs of it; the admin has lists.manage too
  { path: "/admin/config", capability: "lists.manage", nav: { label: "Configuration", shortLabel: "Config.", icon: "lists", group: "admin" } },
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

/** Whether these rights open a route; `chef`: the person is a chef de service (staff.is_supervisor). */
const opens = (rights: Rights, route: AppRoute, chef: boolean) => can(rights, route.capability) || (route.orChef === true && chef);

/**
 * Whether a signed-in account may open a path; unknown paths are left to Next (404).
 * Every page checks it first (lib/server/session.ts requireRoute).
 */
export function canOpenPath(rights: Rights, pathname: string, chef = false): boolean {
  if (ACCOUNT_PATHS.some((p) => under(pathname, p))) return true;
  const route = routeFor(pathname);
  return route ? opens(rights, route, chef) : true;
}

/** Where an account lands after signing in (and when it opens a page it may not). */
export function homeFor(rights: Rights): string {
  if (can(rights, "dashboard.view")) return "/dashboard";
  if (can(rights, "staff.manage")) return "/staff";
  if (can(rights, "rooms.view")) return "/rooms";
  // a role with none of those (a team role, the IT manager): its first working page;
  // the basic role has no working page: its calendar (its hours and reminders) is its home
  const mine = ROUTES.filter((r) => can(rights, r.capability));
  return (mine.find((r) => r.home !== false) ?? mine.find((r) => r.path === "/calendar") ?? mine[0])?.path ?? "/settings";
}

/**
 * The menu of a role (sidebar, phone tab bar): allowed pages in table order, its home
 * page first (RH lands on Personnel). Top-bar pages are not in it (barFor).
 */
export function navFor(rights: Rights, chef = false): AppRoute[] {
  const home = homeFor(rights);
  const routes = ROUTES.filter((r) => r.nav && !r.nav.bar && opens(rights, r, chef) && (!r.nav.listedFor || can(rights, r.nav.listedFor)));
  return [...routes.filter((r) => r.path === home), ...routes.filter((r) => r.path !== home)];
}

/** The pages of a role shown in the top bar, beside the bell (messages, the calendar). */
export function barFor(rights: Rights): AppRoute[] {
  return ROUTES.filter((r) => r.nav?.bar && can(rights, r.capability));
}

/** Tabs on a phone, before « Plus » (which the shell always adds): 4 at most, so 5 in all. */
export const PHONE_TABS_MAX = 4;

/**
 * The phone tab bar of a role, as paths: what it works from all day, in thumb reach.
 * Its home and the next pages of its menu (3 at most), then messages, then the
 * calendar if there is room (a role whose home is the calendar has it first). The rest
 * of the menu is in « Plus »; the calendar, when it is not a tab, stays in the top bar.
 */
export function phoneTabsFor(rights: Rights, chef = false): string[] {
  const bar = barFor(rights).map((r) => r.path);
  const tabs: string[] = [];
  if (homeFor(rights) === "/calendar" && bar.includes("/calendar")) tabs.push("/calendar");
  tabs.push(...navFor(rights, chef).slice(0, 3).map((r) => r.path));
  if (bar.includes("/messages")) tabs.push("/messages");
  if (tabs.length < PHONE_TABS_MAX && bar.includes("/calendar") && !tabs.includes("/calendar")) tabs.push("/calendar");
  return tabs.slice(0, PHONE_TABS_MAX);
}
