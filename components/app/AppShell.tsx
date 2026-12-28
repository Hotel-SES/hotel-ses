"use client";

import { memo, useCallback, useMemo, useRef, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, History, LogOut, Settings } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Sidebar, useSidebar, type SidebarItem, type SidebarSection } from "@/components/ui/sidebar";
import { cn } from "@/lib/utils";
import { signOutToLogin } from "@/lib/session";
import { ROLE_BADGE, ROLE_LABEL, type Role } from "@/lib/roles";
import { homeFor } from "@/lib/routes";
import { useRights } from "./RightsProvider";
import { NotificationButton } from "./NotificationBell";
import { CommandSearch } from "./CommandSearch";
import { PullToRefresh } from "./PullToRefresh";
import { ProductTour } from "./ProductTour";
import { HotelLogo } from "./HotelLogo";
import { useHotel } from "./HotelLists";
import { AppBadge } from "./AppBadge";
import { ConnectionBanner } from "./ConnectionBanner";
import { CallBanner } from "@/components/features/meetings/MiniCall";
import { BottomNav, MenuButton } from "./BottomNav";
import { useAppNav, type NavBadges, type NavTabItem } from "./nav";
import { useQuickDispatch } from "./QuickDispatch";
import { useLiveCounts } from "./LiveBadges";
import { APP_NAME } from "@/lib/brand";

const TONE_TEXT = { muted: "text-fg-muted", success: "text-success", special: "text-special" } as const;

const signOut = () => void signOutToLogin();

/** The signed-in person, as the shell shows them. */
export interface ShellUser {
  name: string;
  /** Address of their avatar (lib/avatar.ts), or null. */
  avatar: string | null;
}

interface AppShellProps {
  /** The signed-in role: decides the menu (lib/routes.ts) and the label under the name. */
  role: Role;
  /** A chef de service: the menu has their service's planning. */
  chef: boolean;
  user: ShellUser;
  /** Counts shown on the Rooms and Requests entries. */
  /** Counts read with the page; messages and the calendar are live (LiveBadges). */
  badges: Omit<NavBadges, "messages" | "calendar">;
  /** The guided tour is offered (server setting PRODUCT_TOUR, off by default). */
  tour: boolean;
  children: ReactNode;
}

/**
 * The app's one shell, for every role. Desktop (md+): collapsible easyui Sidebar +
 * top bar with messages, the calendar and the bell. Phone: a top bar with the page's
 * title, the search and « Menu » (the role's pages), and a tab bar (BottomNav) with
 * home, messages, the calendar and the bell. Both say who is signed in: the person's name with
 * their role under it (sidebar footer; on a phone, the menu drawer). Each menu entry is a page; the
 * active one follows the URL. The page itself scrolls; the sidebar is sticky, so
 * there is never a nested scroll container.
 */
export default function AppShell({ role, chef, user, badges: pageBadges, tour, children }: AppShellProps) {
  const live = useLiveCounts();
  const badges = useMemo<NavBadges>(() => ({ ...pageBadges, ...live }), [pageBadges, live]);
  const rights = useRights();
  const { items, sections: pageSections, barItems, title, crumb } = useAppNav(rights, chef, badges);
  const quick = useQuickDispatch();
  const navSections: { title?: string; items: NavTabItem[] }[] = quick
    ? pageSections.map((s, i) => (i === 0 ? { ...s, items: [...s.items, { id: "backfill", label: "Incident passé", icon: <History aria-hidden />, isActive: false, onClick: quick.openBackfill }] } : s))
    : pageSections;
  const pathname = usePathname();

  // Phone: tabs for home, messages, the calendar and the bell; « Menu » (top right) has
  // the role's pages. Computer: messages, the calendar and the bell in the top bar.
  const home = homeFor(rights);
  const homeItem = [...items, ...barItems].find((i) => i.id === home);
  const messagesItem = barItems.find((i) => i.id === "/messages");
  const searchPages = useMemo(() => [...items, ...barItems], [items, barItems]);

  // Latest items behind a ref so the sidebar callback never changes identity.
  const entries = navSections.flatMap((s) => s.items.flatMap((i) => [i, ...(i.children ?? [])]));
  const itemsRef = useRef(entries);
  itemsRef.current = entries;
  const activeId = items.find((i) => i.isActive)?.id ?? "";
  const onActiveChange = useCallback((id: string) => {
    itemsRef.current.find((i) => i.id === id)?.onClick();
  }, []);

  // Rebuild sidebar data only when what it displays changes (lib/routes.ts navSections).
  const navKey = entries.map((i) => `${i.id}:${i.label}:${i.badge ?? ""}`).join("|");
  const sectionsRef = useRef(navSections);
  sectionsRef.current = navSections;
  const sections = useMemo<SidebarSection[]>(
    () => {
      const toItem = (i: NavTabItem): SidebarItem => ({ id: i.id, label: i.label, icon: i.icon, badge: i.badge ? i.badge : undefined, badgeTone: i.badgeTone, children: i.children?.map((c) => ({ id: c.id, label: c.label, icon: c.icon })), defaultOpen: true });
      return sectionsRef.current.map((s) => ({ title: s.title, items: s.items.map(toItem) }));
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [navKey]
  );

  // The top bar: the page's title, the search; messages, the calendar and the bell on a
  // computer (tabs on a phone); « Menu » on a phone.
  const header = (
    // z-40, the tab bar's layer: the header's menus open over the page's floating buttons (« + », selection bars: z-30)
    <header className={cn("sticky top-0 z-40 border-b print:hidden border-border bg-bg/85 pt-[var(--safe-top)] backdrop-blur-md", messagesItem?.isActive && "max-md:hidden")}>
      <div className="mx-auto flex h-14 w-full max-w-screen-2xl items-center gap-2 px-page sm:gap-3">
        <Brand className="md:hidden max-[359px]:hidden" wordmarkClassName="sr-only" />
        {crumb ? (
          <nav aria-label="Fil d’Ariane" className="flex min-w-0 flex-1 items-center gap-1 text-base">
            <Link href={crumb.parent} className="focus-ring shrink-0 rounded text-fg-muted transition-colors hover:text-fg">
              {title}
            </Link>
            <ChevronRight className="size-4 shrink-0 text-fg-subtle" aria-hidden />
            <h1 className="min-w-0 truncate font-semibold tracking-tight" aria-current="page">
              {crumb.label}
            </h1>
          </nav>
        ) : (
          <h1 className="min-w-0 flex-1 truncate text-base font-semibold tracking-tight">{title}</h1>
        )}
        <div className="flex shrink-0 items-center gap-0.5 md:gap-1">
          <CommandSearch pages={searchPages} tour={tour} />
          <div className="hidden items-center gap-1 md:flex">
            {barItems.map((item) => (
              <BarLink key={item.id} item={item} />
            ))}
            <NotificationButton />
          </div>
          <MenuButton className="md:hidden" menu={navSections} user={user} who={<WhoIsSignedIn role={role} user={user} />} onSignOut={signOut} />
        </div>
      </div>
    </header>
  );

  // Messages fill the screen below the app's bars instead of scrolling as a page: the
  // menu and the top bar stay on a computer; on a phone the list keeps the tab bar (its
  // own title replaces the top bar) and an open conversation takes the whole screen, its
  // composer where the tab bar was (as WhatsApp or Teams do: the keyboard needs the room).
  // Pinned to the visible screen (fixed, inset 0), not sized in dvh: in the installed app
  // on Android, 100dvh came out taller than the screen, so the page scrolled and hid the
  // header or the tabs under the system bars.
  // One tree for every page, only the classes change: the sidebar, the bars and the bell
  // stay mounted from a page to Messages and back (a collapsed sidebar stays collapsed).
  const pinned = messagesItem?.isActive === true;
  const inConversation = pinned && /^\/messages\/\d+/.test(pathname);

  return (
    <div className={cn("flex", pinned ? "fixed inset-0 overflow-hidden" : "min-h-dvh")}>
      <AppBadge messages={badges.messages} />
      {!pinned && <PullToRefresh />}
      {tour && <ProductTour role={role} name={user.name} />}
      <ShellSidebar sections={sections} activeId={activeId} onActiveChange={onActiveChange} role={role} user={user} fill={pinned} />

      <div className="flex min-w-0 flex-1 flex-col">
        {header}

        <main id="main" className={pinned ? "flex min-h-0 flex-1 flex-col overflow-hidden" : "flex-1 px-page pb-[calc(5rem+var(--safe-bottom))] pt-section md:pb-8 print:p-0!"}>
          <div className={pinned ? "flex min-h-0 flex-1 flex-col" : "mx-auto flex w-full max-w-screen-2xl flex-col gap-section"}>
            <ConnectionBanner />
            <CallBanner />
            {children}
          </div>
        </main>

        {/* over the page's bottom on a scrolling page; the last row of Messages' screen; kept but hidden in a conversation */}
        <BottomNav home={homeItem} bar={barItems} placement={pinned ? "static" : "fixed"} hidden={inConversation} />
      </div>
    </div>
  );
}

/* ───────────── memoised shell parts ───────────── */

const ShellSidebar = memo(function ShellSidebar({
  sections,
  activeId,
  onActiveChange,
  role,
  user,
  fill = false,
}: {
  sections: SidebarSection[];
  activeId: string;
  onActiveChange: (id: string) => void;
  role: Role;
  user: ShellUser;
  /** In a pinned screen (messages): as tall as it, not the window (dvh can be taller there). */
  fill?: boolean;
}) {
  // rebuilt only when the person shown changes (the layout passes a new object each time)
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const footer = useMemo(() => <SidebarFooter role={role} user={user} />, [role, user.name, user.avatar]);
  return (
    <Sidebar
      className={cn("sticky top-0 print:hidden!", fill ? "h-full" : "h-dvh")}
      sections={sections}
      activeId={activeId}
      onActiveChange={onActiveChange}
      header={BRAND}
      footer={footer}
    />
  );
});

/** The hotel's logo and name, with the product under it: sidebar header and mobile top bar. */
/** `wordmarkClassName` lets the phone top bar keep only the logo, to leave room for the page's name. */
export const Brand = memo(function Brand({ className, wordmarkClassName }: { className?: string; wordmarkClassName?: string }) {
  const hotel = useHotel();
  return (
    <div className={cn("flex min-w-0 shrink-0 items-center gap-3", className)} title={hotel.name}>
      <HotelLogo hotel={hotel} className="size-8 rounded-lg text-sm" />
      <span className={cn("flex min-w-0 flex-col leading-tight", wordmarkClassName)}>
        <span className="truncate text-sm font-semibold tracking-tight text-fg">{hotel.name}</span>
        <span className="truncate text-xs text-fg-muted">
          Propulsé par <span className="uppercase">{APP_NAME}</span>
        </span>
      </span>
    </div>
  );
});
const BRAND = <Brand />;

/** The signed-in person: their name, and their role under it. */
function WhoIsSignedIn({ role, user, className }: { role: Role; user: ShellUser; className?: string }) {
  return (
    <span className={cn("flex min-w-0 flex-col leading-tight", className)}>
      <span className="max-w-full truncate text-sm font-medium text-fg">{user.name}</span>
      <span className={cn("max-w-full truncate text-xs", TONE_TEXT[ROLE_BADGE[role].tone])}>{ROLE_LABEL[role]}</span>
    </span>
  );
}

function SidebarFooter({ role, user }: { role: Role; user: ShellUser }) {
  const { collapsed, showTip, hideTip } = useSidebar();
  const tip = `${user.name} · ${ROLE_LABEL[role]}`;
  // the sidebar's styled tooltip (same as nav items), never the browser's `title`
  const tipFor = (label: string, when = true) => ({
    onMouseEnter: (e: React.MouseEvent<HTMLElement>) => when && showTip(e.currentTarget, label),
    onFocus: (e: React.FocusEvent<HTMLElement>) => when && showTip(e.currentTarget, label),
    onMouseLeave: hideTip,
    onBlur: hideTip,
  });
  return (
    // one row: the account (opens Paramètres, the gear says so) and « Se déconnecter » beside it; stacked on the rail
    <div className={cn("mb-1 flex items-center gap-1", collapsed && "flex-col")}>
      <Link
        href="/settings"
        aria-label={`Paramètres : ${user.name}, ${ROLE_LABEL[role]}`}
        className={cn("focus-ring flex min-w-0 items-center gap-3 rounded-lg py-2 transition-colors hover:bg-surface-hover", collapsed ? "w-full justify-center px-0" : "flex-1 px-2")}
        {...tipFor(tip, collapsed)}
      >
        <Avatar src={user.avatar} name={user.name} />
        {!collapsed && <WhoIsSignedIn role={role} user={user} className="flex-1" />}
        {!collapsed && <Settings className="mr-1 size-[18px] shrink-0 text-fg-muted" aria-hidden />}
      </Link>
      <button
        type="button"
        onClick={signOut}
        aria-label="Se déconnecter"
        className="focus-ring grid size-9 shrink-0 place-items-center rounded-lg text-fg-muted transition-colors hover:bg-danger-subtle hover:text-danger [&>svg]:size-[18px]"
        {...tipFor("Se déconnecter")}
      >
        <LogOut aria-hidden />
      </button>
    </div>
  );
}

/** A top-bar page (messages, the calendar): an icon with its unread count, marked when open. */
function BarLink({ item }: { item: NavTabItem }) {
  const count = item.badge ?? 0;
  // « nouveau » fits both: unread messages, reminders not yet seen in the calendar
  const label = count ? `${item.label} : ${count} nouveau${count > 1 ? "x" : ""}` : item.label;
  return (
    <Link
      href={item.id}
      data-tour={item.id.slice(1)}
      aria-label={label}
      title={item.label}
      aria-current={item.isActive ? "page" : undefined}
      className={cn(
        "focus-ring relative grid size-10 shrink-0 place-items-center rounded-lg transition-colors hover:bg-surface-hover hover:text-fg [&>svg]:size-5",
        "after:absolute after:-inset-0.5 after:content-['']",
        item.isActive ? "bg-surface-hover text-fg" : "text-fg-muted"
      )}
    >
      {item.icon}
      {count > 0 && (
        <span className="absolute right-1 top-1 grid min-w-[1.125rem] place-items-center rounded-full bg-danger-solid px-1 text-xs font-semibold leading-[1.125rem] text-white tabular-nums" aria-hidden>
          {count > 9 ? "9+" : count}
        </span>
      )}
    </Link>
  );
}

/** Borderless icon button or link: 40px visual, 44px hit area. */
export function GhostIconButton({
  label,
  onClick,
  href,
  className,
  children,
}: {
  label: string;
  onClick?: () => void;
  href?: string;
  className?: string;
  children: ReactNode;
}) {
  const cls = cn(
    "focus-ring relative grid size-10 place-items-center rounded-lg text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg",
    "after:absolute after:-inset-0.5 after:content-[''] [&>svg]:size-5",
    className
  );
  return href ? (
    <Link href={href} aria-label={label} title={label} className={cls}>
      {children}
    </Link>
  ) : (
    <button type="button" onClick={onClick} aria-label={label} title={label} className={cls}>
      {children}
    </button>
  );
}
