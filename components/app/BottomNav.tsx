"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { Bell, House, LogOut, Menu, Settings } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import { notificationsLabel, useNotifications } from "./NotificationBell";
import type { NavTabItem } from "./nav";

/**
 * Phone tab bar (below md), the same five tabs for every role:
 *
 *   Accueil · Menu · Messages · Alertes · Profil
 *
 * « Accueil » is the role's home page (lib/routes.ts homeFor). « Menu » opens a drawer
 * with the role's pages and the calendar (its count adds up theirs), and the account's
 * settings and sign-out. easyui has no bottom-nav component, so this one
 * follows its conventions: neutral surfaces, spring indicator, 44px+ targets.
 */
export function BottomNav({
  home,
  messages,
  menu: items,
  user,
  who,
  onSignOut,
  settingsActive,
}: {
  /** The role's home page. */
  home?: NavTabItem;
  messages?: NavTabItem;
  /** Listed in the menu drawer: the role's pages and the calendar. */
  menu: NavTabItem[];
  user: { name: string; avatar: string | null };
  /** Name and role, at the top of the drawer. */
  who: ReactNode;
  onSignOut: () => void;
  settingsActive?: boolean;
}) {
  const router = useRouter();
  const notifications = useNotifications();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuActive = items.some((i) => i.isActive && i.id !== home?.id);
  const menuBadge = items.reduce((n, i) => n + (i.badgeTone === "alert" && i.badge ? i.badge : 0), 0);
  const go = (onClick: () => void) => {
    setMenuOpen(false);
    onClick();
  };

  return (
    <>
      <nav aria-label="Navigation" className="glass-surface fixed inset-x-0 bottom-0 z-40 border-x-0 border-b-0 pb-[var(--safe-bottom)] md:hidden">
        <ul className="mx-auto grid max-w-lg grid-cols-5">
          <li>
            {home && <Tab active={home.isActive && !menuOpen} onClick={home.onClick} icon={<House aria-hidden />} label="Accueil" ariaLabel={`Accueil : ${home.label}`} />}
          </li>
          <li>
            <Tab active={menuActive || menuOpen} onClick={() => setMenuOpen(true)} icon={<Menu aria-hidden />} label="Menu" badge={menuBadge} haspopup />
          </li>
          <li>
            {messages && <Tab active={messages.isActive} onClick={messages.onClick} icon={messages.icon} label={messages.label} badge={messages.badge} />}
          </li>
          <li>
            <Tab
              active={notifications.isOpen}
              onClick={notifications.show}
              icon={<Bell aria-hidden />}
              label="Alertes"
              ariaLabel={notificationsLabel(notifications.unread)}
              badge={notifications.unread}
              haspopup
            />
          </li>
          <li>
            <Tab active={!!settingsActive} onClick={() => router.push("/settings")} icon={<Avatar src={user.avatar} name={user.name} className="size-6 text-[10px]" />} label="Profil" ariaLabel={`Profil : ${user.name}`} />
          </li>
        </ul>
      </nav>

      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent side="left" className="border-border bg-surface text-fg">
          <SheetHeader className="border-b border-border">
            <SheetTitle className="sr-only">Menu</SheetTitle>
            <SheetDescription className="sr-only">Les pages de votre compte</SheetDescription>
            <div className="flex items-center gap-3">
              <Avatar src={user.avatar} name={user.name} size="md" />
              {who}
            </div>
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
          <SheetFooter className="border-border px-3 pb-[calc(0.75rem+var(--safe-bottom))] pt-2">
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
}: {
  active: boolean;
  onClick: () => void;
  icon: ReactNode;
  label: string;
  ariaLabel?: string;
  badge?: number;
  haspopup?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      aria-current={active && !haspopup ? "page" : undefined}
      aria-haspopup={haspopup ? "dialog" : undefined}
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
          <span className="absolute -right-2.5 -top-1.5 min-w-[1.125rem] rounded-full bg-danger-solid px-1 text-center text-[10px] font-semibold leading-[1.125rem] text-white tabular-nums" aria-hidden={ariaLabel ? true : undefined}>
            {badge > 99 ? "99+" : badge}
            {!ariaLabel && <span className="sr-only"> à traiter</span>}
          </span>
        )}
      </span>
      <span className="max-w-full truncate px-1">{label}</span>
    </button>
  );
}
