"use client";

import { memo, useCallback, useMemo, useRef, type ReactNode } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { LogOut, Settings } from "lucide-react";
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
import { BottomNav, MenuButton } from "./BottomNav";
import { useAppNav, type NavBadges, type NavTabItem } from "./nav";
import { useLiveCounts } from "./LiveBadges";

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
  const { items, barItems, title } = useAppNav(rights, chef, badges);
  const pathname = usePathname();

  // Phone: tabs for home, messages, the calendar and the bell; « Menu » (top right) has
  // the role's pages. Computer: messages, the calendar and the bell in the top bar.
  const home = homeFor(rights);
  const homeItem = [...items, ...barItems].find((i) => i.id === home);
  const messagesItem = barItems.find((i) => i.id === "/messages");
  const menuItems = items;
  const searchPages = useMemo(() => [...items, ...barItems], [items, barItems]);

  // Latest items behind a ref so the sidebar callback never changes identity.
  const itemsRef = useRef(items);
  itemsRef.current = items;
  const activeId = items.find((i) => i.isActive)?.id ?? "";
  const onActiveChange = useCallback((id: string) => {
    itemsRef.current.find((i) => i.id === id)?.onClick();
  }, []);

  // Rebuild sidebar data only when what it displays changes.
  // Daily work first, then « Administration » (accounts, room configuration) when the role has it.
  const navKey = items.map((i) => `${i.id}:${i.label}:${i.badge ?? ""}`).join("|");
  const sections = useMemo<SidebarSection[]>(
    () => {
      const toItem = (i: NavTabItem): SidebarItem => ({ id: i.id, label: i.label, icon: i.icon, badge: i.badge ? i.badge : undefined, badgeTone: i.badgeTone });
      const daily = itemsRef.current.filter((i) => !i.group).map(toItem);
      const admin = itemsRef.current.filter((i) => i.group === "admin").map(toItem);
      return [{ items: daily }, ...(admin.length ? [{ title: "Administration", items: admin }] : [])];
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [navKey]
  );

  // The top bar: the page's title, the search; messages, the calendar and the bell on a
  // computer (tabs on a phone); « Menu » on a phone.
  const header = (
    // z-40, the tab bar's layer: the header's menus open over the page's floating buttons (« + », selection bars: z-30)
    <header className="sticky top-0 z-40 border-b print:hidden border-border bg-bg/85 pt-[var(--safe-top)] backdrop-blur-md">
      <div className="mx-auto flex h-14 w-full max-w-screen-2xl items-center gap-2 px-page sm:gap-3">
        <Brand className="md:hidden max-[359px]:hidden" wordmarkClassName="sr-only" />
        <h1 className="min-w-0 flex-1 truncate text-base font-semibold tracking-tight">{title}</h1>
        <div className="flex shrink-0 items-center gap-0.5 md:gap-1">
          <CommandSearch pages={searchPages} tour={tour} />
          <div className="hidden items-center gap-1 md:flex">
            {barItems.map((item) => (
              <BarLink key={item.id} item={item} />
            ))}
            <NotificationButton />
          </div>
          <MenuButton className="md:hidden" menu={menuItems} user={user} who={<WhoIsSignedIn role={role} user={user} />} onSignOut={signOut} />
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
  if (messagesItem?.isActive) {
    const inConversation = /^\/messages\/\d+/.test(pathname);
    return (
      <div className="fixed inset-0 flex overflow-hidden">
        <AppBadge messages={badges.messages} />
        <ShellSidebar sections={sections} activeId={activeId} onActiveChange={onActiveChange} role={role} user={user} fill />
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="hidden md:block">{header}</div>
          <ConnectionBanner />
          <main id="main" className="min-h-0 flex-1 overflow-hidden">
            {children}
          </main>
          {!inConversation && <BottomNav home={homeItem} bar={barItems} placement="static" />}
        </div>
      </div>
    );
  }

  return (
    <div className="flex min-h-dvh">
      <AppBadge messages={badges.messages} />
      <PullToRefresh />
      {tour && <ProductTour role={role} name={user.name} />}
      <ShellSidebar sections={sections} activeId={activeId} onActiveChange={onActiveChange} role={role} user={user} />

      <div className="flex min-w-0 flex-1 flex-col">
        {header}

        <main id="main" className="flex-1 px-page pb-[calc(5rem+var(--safe-bottom))] pt-section md:pb-8 print:p-0!">
          <div className="mx-auto flex w-full max-w-screen-2xl flex-col gap-section">
            <ConnectionBanner />
            {children}
          </div>
        </main>
      </div>

      <BottomNav home={homeItem} bar={barItems} />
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

/** The hotel's logo and "Hotel SES": sidebar header and mobile top bar. */
/** `wordmarkClassName` lets the phone top bar keep only the logo, to leave room for the name. */
export const Brand = memo(function Brand({ className, wordmarkClassName }: { className?: string; wordmarkClassName?: string }) {
  const hotel = useHotel();
  return (
    <div className={cn("flex min-w-0 shrink-0 items-center gap-2.5", className)} title={hotel.name}>
      <HotelLogo hotel={hotel} className="size-8 rounded-lg text-sm" />
      <p className={cn("truncate text-sm font-semibold tracking-tight", wordmarkClassName)}>Hotel SES</p>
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
  return (
    <>
      <Link
        href="/settings"
        aria-label={`Paramètres : ${user.name}, ${ROLE_LABEL[role]}`}
        className={cn("focus-ring mb-1 flex w-full items-center gap-2.5 rounded-lg py-1.5 transition-colors hover:bg-surface-hover", collapsed ? "justify-center px-0" : "px-1.5")}
        onMouseEnter={(e) => collapsed && showTip(e.currentTarget, tip)}
        onFocus={(e) => collapsed && showTip(e.currentTarget, tip)}
        onMouseLeave={hideTip}
        onBlur={hideTip}
      >
        <Avatar src={user.avatar} name={user.name} />
        {!collapsed && <WhoIsSignedIn role={role} user={user} className="flex-1" />}
        {/* the whole row opens Paramètres; the gear says so */}
        {!collapsed && <Settings className="mr-1 size-[18px] shrink-0 text-fg-muted" aria-hidden />}
      </Link>
      <FooterRow onClick={signOut} icon={<LogOut />} label="Se déconnecter" collapsed={collapsed} className="hover:bg-danger-subtle hover:text-danger" />
    </>
  );
}

/** A sidebar footer action: link or button, icon-only when collapsed. */
function FooterRow({
  href,
  onClick,
  icon,
  label,
  collapsed,
  className,
}: {
  href?: string;
  onClick?: () => void;
  icon: ReactNode;
  label: string;
  collapsed: boolean;
  className?: string;
}) {
  const cls = cn(
    "focus-ring flex h-9 w-full items-center gap-3 rounded-lg px-2.5 text-sm text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg",
    className
  );
  const content = (
    <>
      <span className="grid size-5 shrink-0 place-items-center [&>svg]:size-[18px]" aria-hidden>
        {icon}
      </span>
      {!collapsed && <span className="flex-1 truncate text-left">{label}</span>}
    </>
  );
  // Collapsed: the rail's styled tooltip (same as nav items), never the browser's `title`.
  const { showTip, hideTip } = useSidebar();
  const a11y = {
    "aria-label": collapsed ? label : undefined,
    onMouseEnter: (e: React.MouseEvent<HTMLElement>) => showTip(e.currentTarget, label),
    onFocus: (e: React.FocusEvent<HTMLElement>) => showTip(e.currentTarget, label),
    onMouseLeave: hideTip,
    onBlur: hideTip,
  };
  return href ? (
    <Link href={href} className={cls} {...a11y}>
      {content}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={cls} {...a11y}>
      {content}
    </button>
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
        <span className="absolute right-1 top-1 grid min-w-[1.125rem] place-items-center rounded-full bg-danger-solid px-1 text-[10px] font-semibold leading-[1.125rem] text-white tabular-nums" aria-hidden>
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
