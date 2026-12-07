"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { Bell, House, LogOut, Menu, Settings } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { unreadLabel, useNotifications } from "./NotificationBell";
import type { NavTabItem } from "./nav";

/**
 * Phone tab bar (below md), what is used all day, in thumb reach:
 *
 *   Accueil · Messages · Calendrier · Notifications
 *
 * (Messages and the calendar when the account has them.) On a computer they are in
 * the top bar. « Accueil » is the role's home page (lib/routes.ts homeFor). The rest
 * of the role's pages are in « Menu », top right on a phone (MenuButton). easyui has
 * no bottom-nav component, so this one follows its conventions: neutral surfaces,
 * spring indicator, 44px+ targets.
 */
export function BottomNav({
  home,
  bar,
}: {
  /** The role's home page. */
  home?: NavTabItem;
  /** Messages and the calendar (lib/routes.ts barFor). */
  bar: NavTabItem[];
}) {
  const { unread, show } = useNotifications();
  const tabs = (home ? 1 : 0) + bar.length + 1;

  return (
    <nav aria-label="Navigation" className="fixed inset-x-0 bottom-0 z-40 print:hidden border-t border-border bg-surface pb-[var(--safe-bottom)] md:hidden">
      <ul className="mx-auto grid max-w-lg" style={{ gridTemplateColumns: `repeat(${tabs}, minmax(0, 1fr))` }}>
        {home && (
          <li>
            <Tab active={home.isActive} onClick={home.onClick} icon={<House aria-hidden />} label="Accueil" ariaLabel={`Accueil : ${home.label}`} />
          </li>
        )}
        {bar.map((item) => {
          const count = item.badge ?? 0;
          return (
            <li key={item.id}>
              <Tab
                active={item.isActive}
                onClick={item.onClick}
                icon={item.icon}
                label={item.shortLabel ?? item.label}
                // « nouveau » fits both: unread messages, reminders not yet seen in the calendar
                ariaLabel={count ? `${item.label} : ${count} nouveau${count > 1 ? "x" : ""}` : item.label}
                badge={count}
                tour={item.id.slice(1)}
              />
            </li>
          );
        })}
        <li>
          <Tab active={false} onClick={show} icon={<Bell aria-hidden />} label="Notifications" ariaLabel={unreadLabel(unread)} badge={unread} tour="bell" haspopup />
        </li>
      </ul>
    </nav>
  );
}

/**
 * « Menu », top right on a phone (md:hidden): the role's pages, the account's settings
 * and sign-out, in a drawer from the right, the side of its button. A dot when one of
 * the pages has something to do.
 */
export function MenuButton({
  menu: items,
  user,
  who,
  onSignOut,
  settingsActive,
  className,
}: {
  /** The role's pages (messages and the calendar are tabs, not listed here). */
  menu: NavTabItem[];
  user: { name: string; avatar: string | null };
  /** Name and role, at the top of the drawer. */
  who: ReactNode;
  onSignOut: () => void;
  settingsActive?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  // a dot, not a total: rooms and requests counted together would mean nothing
  const needsAttention = items.some((i) => i.badgeTone === "alert" && !!i.badge);
  const go = (onClick: () => void) => {
    setOpen(false);
    onClick();
  };

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        data-tour="menu"
        aria-label={needsAttention ? "Menu : des éléments à traiter" : "Menu"}
        aria-haspopup="dialog"
        aria-expanded={open}
        title="Menu"
        className={cn(
          "focus-ring relative grid size-10 shrink-0 place-items-center rounded-lg transition-colors hover:bg-surface-hover hover:text-fg [&>svg]:size-5",
          "after:absolute after:-inset-0.5 after:content-['']",
          open ? "bg-surface-hover text-fg" : "text-fg-muted",
          className
        )}
      >
        <Menu aria-hidden />
        {needsAttention && <span className="absolute right-1.5 top-1.5 size-2.5 rounded-full bg-danger-solid ring-2 ring-bg" aria-hidden />}
      </button>

      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="border-border bg-surface text-fg">
          <SheetHeader className="border-b border-border">
            <SheetTitle className="sr-only">Menu</SheetTitle>
            <SheetDescription className="sr-only">Les pages de votre compte</SheetDescription>
            {/* the account: opens Paramètres */}
            <button
              type="button"
              onClick={() => go(() => router.push("/settings"))}
              aria-label={`Votre compte : ${user.name}, Paramètres`}
              className="focus-ring -mx-2 flex items-center gap-3 rounded-lg p-2 text-left transition-colors hover:bg-surface-hover"
            >
              <Avatar src={user.avatar} name={user.name} size="md" />
              {who}
            </button>
          </SheetHeader>
          <SheetBody className="px-3 py-3">
            <MenuList items={items.filter((i) => !i.group)} onPick={go} />
            {items.some((i) => i.group === "admin") && (
              <>
                <p className="px-3 pb-1 pt-4 text-xs font-medium text-fg-muted">Administration</p>
                <MenuList items={items.filter((i) => i.group === "admin")} onPick={go} />
              </>
            )}
          </SheetBody>
          <SheetFooter className="flex-col items-stretch gap-1 border-border px-3 pb-[calc(0.75rem+var(--safe-bottom))] pt-2">
            <MenuRow icon={<Settings aria-hidden />} label="Paramètres" active={!!settingsActive} onClick={() => go(() => router.push("/settings"))} />
            <MenuRow icon={<LogOut aria-hidden />} label="Se déconnecter" onClick={() => go(onSignOut)} className="hover:bg-danger-subtle hover:text-danger" />
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </>
  );
}

function MenuList({ items, onPick }: { items: NavTabItem[]; onPick: (onClick: () => void) => void }) {
  return (
    <ul className="flex flex-col gap-1">
      {items.map((item) => (
        <li key={item.id}>
          <MenuRow icon={item.icon} label={item.label} active={item.isActive} badge={item.badgeTone === "alert" ? item.badge : undefined} onClick={() => onPick(item.onClick)} />
        </li>
      ))}
    </ul>
  );
}

function MenuRow({ icon, label, active = false, badge, onClick, className }: { icon: ReactNode; label: string; active?: boolean; badge?: number; onClick: () => void; className?: string }) {
  return (
    <button
      type="button"
      aria-current={active ? "page" : undefined}
      onClick={onClick}
      className={cn(
        "focus-ring flex min-h-12 w-full items-center gap-3 rounded-lg px-3 text-left text-sm font-medium transition-colors [&_svg]:size-5",
        active ? "bg-surface-hover text-brand" : "text-fg hover:bg-surface-hover",
        className
      )}
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {!!badge && (
        <span className="min-w-[1.25rem] rounded-full bg-danger-solid px-1.5 text-center text-xs font-semibold leading-5 text-white tabular-nums">
          {badge > 99 ? "99+" : badge}
          <span className="sr-only"> à traiter</span>
        </span>
      )}
    </button>
  );
}

function Tab({
  active,
  onClick,
  icon,
  label,
  ariaLabel,
  badge,
  haspopup,
  tour,
}: {
  active: boolean;
  onClick: () => void;
  icon: ReactNode;
  label: string;
  /** Says the count too, when there is one (the visible badge is then hidden from screen readers). */
  ariaLabel: string;
  badge?: number;
  haspopup?: boolean;
  /** Guided-tour target (lib/tour.ts); the tour points at whichever copy is on screen. */
  tour?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      aria-current={active && !haspopup ? "page" : undefined}
      aria-haspopup={haspopup ? "dialog" : undefined}
      data-tour={tour}
      className={cn(
        "focus-ring relative flex min-h-16 w-full flex-col items-center justify-center gap-1 text-[11px] font-medium transition-colors",
        active ? "text-brand" : "text-fg-muted hover:text-fg"
      )}
    >
      {active && (
        <motion.span
          layoutId="bottom-nav-indicator"
          transition={{ type: "spring", stiffness: 420, damping: 36 }}
          className="absolute inset-x-4 top-0 h-0.5 rounded-full bg-brand"
          aria-hidden
        />
      )}
      <span className="relative grid size-6 place-items-center [&>svg]:size-5">
        {icon}
        {!!badge && badge > 0 && (
          <span className="absolute -right-2.5 -top-1.5 min-w-[1.125rem] rounded-full bg-danger-solid px-1 text-center text-[10px] font-semibold leading-[1.125rem] text-white tabular-nums" aria-hidden>
            {badge > 99 ? "99+" : badge}
          </span>
        )}
      </span>
      <span className="max-w-full truncate px-1">{label}</span>
    </button>
  );
}
