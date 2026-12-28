import { can, type Capability, type Rights } from "./permissions";
import type { RequestKind } from "./request-kinds";
import type { Role } from "./roles";

/**
 * The app's pages, one table: who may open each one (by capability) and how it
 * appears in the menu. Read by the proxy, the pages (requireRoute) and the shell.
 * Plain data (no React). Who may open what follows the rights of the signed-in
 * account (lib/permissions.ts Rights), read per request.
 */

export type NavIcon = "dashboard" | "rooms" | RequestKind | "staff" | "analytics" | "accounts" | "inventory" | "access" | "activity" | "maintenance" | "housekeeping" | "service" | "calendar" | "messages" | "planning" | "lists" | "editorial" | "history";

/** Menu sections, in order; a route without one is daily work (« Exploitation »). */
export type NavGroup = "marketing" | "work" | "team" | "insight" | "admin";
const NAV_GROUPS: readonly { id: NavGroup; title: string }[] = [
  { id: "marketing", title: "Marketing" },
  { id: "work", title: "Exploitation" },
  { id: "team", title: "Équipe" },
  { id: "insight", title: "Pilotage" },
  { id: "admin", title: "Administration" },
];
/** Below this many pages the menu is one list: titles over one or two pages each are noise. */
const SECTIONED_FROM = 5;

export interface AppRoute {
  path: string;
  capability: Capability;
  /** Also open to whoever has one of these. */
  orCan?: readonly Capability[];
  /** False for a page everyone has but nobody works from (messages, the calendar): a role lands there only if it has nothing else (the calendar, then). */
  home?: false;
  /**
   * In the menu when set. `group` is its section (NAV_GROUPS; none: « Exploitation »). `bar: true` puts it in the top bar instead, as an icon beside the bell,
   * on every screen size: pages everyone has, reached from anywhere. `listedFor` lists
   * it only for the roles that have that capability too, `role` for that role alone, `forChef` for a chef de service (others reach it by a link).
   */
  nav?: { label: string; shortLabel?: string; icon: NavIcon; badge?: "attention" | RequestKind | "messages" | "calendar"; group?: NavGroup; bar?: true; listedFor?: Capability; role?: Role; forChef?: true };
  /** Its name in the top bar when it is not in the menu. */
  title?: string;
  /** Also open to a chef de service (staff.is_supervisor), whatever their role: the page shows their own service. */
  orChef?: true;
  /** The page of one's own service: not for the admin, who has every request in /requests. */
  ownService?: true;
}

export const ROUTES: AppRoute[] = [
  { path: "/dashboard", capability: "dashboard.view", nav: { label: "Tableau de bord", shortLabel: "Accueil", icon: "dashboard" } },
  { path: "/rooms", capability: "rooms.view", nav: { label: "Chambres", icon: "rooms", badge: "attention" } },
  { path: "/reclamations", capability: "requests.view", nav: { label: "Réclamations", icon: "complaint", badge: "complaint" } },
  { path: "/interventions", capability: "requests.view", nav: { label: "Interventions", icon: "intervention", badge: "intervention" } },
  { path: "/demandes", capability: "requests.view", nav: { label: "Demandes", icon: "demand", badge: "demand" } },
  // one request, or the three types together: reached by a link, never from the menu
  { path: "/requests", capability: "requests.view", title: "À suivre" },
  { path: "/maintenance", capability: "maintenance.work", nav: { label: "Maintenance", icon: "maintenance" } },
  { path: "/housekeeping", capability: "housekeeping.work", nav: { label: "Gouvernance", icon: "housekeeping" } },
  { path: "/service", capability: "service.work", ownService: true, nav: { label: "Mon service", icon: "service" } },
  { path: "/analytics", capability: "analytics.view", nav: { label: "Analyses", icon: "analytics", group: "insight" } },
  // whose work it shows: lib/server/history.ts
  { path: "/historique", capability: "requests.view", orCan: ["maintenance.work", "housekeeping.work", "service.work"], home: false, nav: { label: "Historique", icon: "history", group: "insight" } },
  // the administrator has every account in /admin/accounts
  { path: "/maintenance/accounts", capability: "maintenance.work", home: false, nav: { label: "Comptes de l’équipe", icon: "accounts", group: "team", forChef: true } },
  { path: "/staff", capability: "staff.manage", nav: { label: "Personnel", icon: "staff", group: "team" } },
  { path: "/planning", capability: "planning.view", home: false, orChef: true, nav: { label: "Emploi du temps", icon: "planning", group: "team" } },
  { path: "/messages", capability: "messages.use", home: false, nav: { label: "Messages", icon: "messages", badge: "messages", bar: true } },
  // meetings: reached from a conversation or the calendar, never from the menu
  { path: "/meetings", capability: "messages.use", home: false },
  { path: "/calendar", capability: "calendar.view", home: false, nav: { label: "Calendrier", icon: "calendar", badge: "calendar", bar: true } },
  { path: "/admin/accounts", capability: "accounts.manage", nav: { label: "Comptes", icon: "accounts", group: "admin" } },
  // rooms and blocks (rooms.inventory: the admin) are tabs of it; the admin has lists.manage too
  { path: "/admin/config", capability: "lists.manage", nav: { label: "Configuration", shortLabel: "Config.", icon: "lists", group: "admin" } },
  { path: "/admin/access", capability: "access.view", nav: { label: "Droits d’accès", shortLabel: "Droits", icon: "access", group: "admin" } },
  // direction has the same events on the Marketing layer of its calendar
  { path: "/marketing/calendar", capability: "marketing.view", nav: { label: "Calendrier éditorial", shortLabel: "Éditorial", icon: "editorial", group: "marketing", role: "marketing" } },
  // under « Avis clients », beside the review sites (components/app/nav.tsx)
  { path: "/marketing/reviews", capability: "reviews.report", home: false, title: "Avis clients" },
  { path: "/admin/activity", capability: "audit.view", nav: { label: "Journal d’activité", shortLabel: "Journal", icon: "activity", group: "admin" } },
];

/** Pages any signed-in account may open. */
export const ACCOUNT_PATHS = ["/settings", "/account"];
export const PASSWORD_PATH = "/account/password";
/** Clears the cookies of a session whose account is disabled or gone, then opens /login (app/signed-out/route.ts). */
export const SIGNED_OUT_PATH = "/signed-out";

const under = (pathname: string, base: string) => pathname === base || pathname.startsWith(`${base}/`);

/** The route a path belongs to (longest matching prefix), or undefined. */
export function routeFor(pathname: string): AppRoute | undefined {
  return ROUTES.filter((r) => under(pathname, r.path)).sort((a, b) => b.path.length - a.path.length)[0];
}

/** Whether these rights open a route; `chef`: the person is a chef de service (staff.is_supervisor). */
const opens = (rights: Rights, route: AppRoute, chef: boolean) =>
  !(route.ownService && rights.role === "admin") && (can(rights, route.capability) || route.orCan?.some((c) => can(rights, c)) === true || (route.orChef === true && chef));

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
  const routes = ROUTES.filter((r) => r.nav && !r.nav.bar && opens(rights, r, chef) && (!r.nav.listedFor || can(rights, r.nav.listedFor)) && (!r.nav.role || r.nav.role === rights.role) && (!r.nav.forChef || chef));
  return [...routes.filter((r) => r.path === home), ...routes.filter((r) => r.path !== home)];
}

/**
 * The menu (navFor) in sections: the one of the role's home page first, untitled (its daily
 * work), then the others in NAV_GROUPS order, titled. A short menu is one untitled list.
 */
export function navSections<T extends { group?: NavGroup }>(menu: readonly T[]): { title?: string; items: T[] }[] {
  if (menu.length < SECTIONED_FROM) return menu.length ? [{ items: [...menu] }] : [];
  const groupOf = (item: T) => item.group ?? "work";
  const first = groupOf(menu[0]);
  const order = [first, ...NAV_GROUPS.map((g) => g.id).filter((id) => id !== first)];
  return order
    .map((id, i) => ({ title: i === 0 ? undefined : NAV_GROUPS.find((g) => g.id === id)!.title, items: menu.filter((item) => groupOf(item) === id) }))
    .filter((section) => section.items.length > 0);
}

/** Where the hotel answers its reviews; each site keeps its own sign-in, and neither can be embedded. */
const REVIEW_LINKS = [
  { href: "https://www.tripadvisor.com/Owners", label: "Tripadvisor" },
  { href: "https://business.holidaycheck.com/", label: "HolidayCheck" },
] as const;

/** Other sites in a role's menu, opened in a new tab. */
export const linksFor = (rights: Rights) => (can(rights, "reviews.report") ? REVIEW_LINKS : []);

/** The pages of a role shown in the top bar, beside the bell (messages, the calendar). */
export function barFor(rights: Rights): AppRoute[] {
  return ROUTES.filter((r) => r.nav?.bar && can(rights, r.capability));
}

/**
 * Where to go after signing in (`?next=` on /login, set when a signed-out person opened
 * an app page, such as a meeting link): a page of this app only, never another site.
 */
export function afterSignIn(next: unknown): string | null {
  if (typeof next !== "string" || !next.startsWith("/") || next.startsWith("//") || next.includes("\\")) return null;
  const path = next.split(/[?#]/)[0];
  return path === "/login" || path === "/" ? null : next;
}
