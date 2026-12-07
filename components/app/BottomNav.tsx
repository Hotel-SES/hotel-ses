"use client";

import { useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Ellipsis, LogOut, Settings } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { cn } from "@/lib/utils";
import type { NavTabItem } from "./nav";

/**
 * Phone tab bar (below md): what the role works from all day, in thumb reach
 * (lib/routes.ts phoneTabsFor), e.g. for the front desk
 *
 *   Accueil · Chambres · Demandes · Messages · Plus
 *
 * « Plus » opens a sheet from the bottom with the rest of the role's pages, the
 * account's settings and sign-out (a dot when one of those pages has something to do).
 * Search, the bell and, when it is not a tab, the calendar are in the top bar.
 * easyui has no bottom-nav component, so this one follows its conventions: neutral
 * surfaces, 44px+ targets; the open tab is marked by its colour.
 */
export function BottomNav({
  tabs,
  more,
  user,
  who,
  onSignOut,
}: {
  /** The tabs, in order (phoneTabsFor). */
  tabs: NavTabItem[];
  /** The role's other pages, listed in « Plus ». */
  more: NavTabItem[];
  user: { name: string; avatar: string | null };
  /** Name and role, at the top of the sheet. */
  who: ReactNode;
  onSignOut: () => void;
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const moreActive = more.some((i) => i.isActive);
  // a dot, not a total: rooms and requests counted together would mean nothing
  const moreNeedsAttention = more.some((i) => i.badgeTone === "alert" && !!i.badge);
  const go = (onClick: () => void) => {
    setOpen(false);
    onClick();
  };

  return (
    <>
      <nav aria-label="Navigation" className="fixed inset-x-0 bottom-0 z-40 print:hidden border-t border-border bg-surface pb-[var(--safe-bottom)] md:hidden">
        <ul className="mx-auto grid max-w-lg" style={{ gridTemplateColumns: `repeat(${tabs.length + 1}, minmax(0, 1fr))` }}>
          {tabs.map((item) => {
            const count = item.badge ?? 0;
            return (
              <li key={item.id}>
                <Tab
                  active={item.isActive && !open}
                  onClick={item.onClick}
                  icon={item.icon}
                  label={item.shortLabel ?? item.label}
                  // the count is said with the name; « nouveau » for messages and the calendar
                  ariaLabel={count ? `${item.label} : ${count} ${item.id === "/messages" || item.id === "/calendar" ? `nouveau${count > 1 ? "x" : ""}` : "à traiter"}` : item.label}
                  badge={count}
                  tour={item.id === "/messages" || item.id === "/calendar" ? item.id.slice(1) : undefined}
                />
              </li>
            );
          })}
          <li>
            <Tab
              active={moreActive || open}
              onClick={() => setOpen(true)}
              icon={<Ellipsis aria-hidden />}
              label="Plus"
              ariaLabel={moreNeedsAttention ? "Plus : des éléments à traiter" : "Plus"}
              dot={moreNeedsAttention}
              haspopup
              tour="menu"
            />
          </li>
        </ul>
      </nav>

      <Sheet open={open} onOpenChange={setOpen}>
        {/* from the bottom, where the thumb already is */}
        <SheetContent side="bottom" className="border-border bg-surface text-fg">
          <SheetHeader className="border-b border-border">
            <SheetTitle className="sr-only">Plus</SheetTitle>
            <SheetDescription className="sr-only">Les autres pages de votre compte, vos paramètres</SheetDescription>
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
            <MenuList items={more.filter((i) => !i.group)} onPick={go} />
            {more.some((i) => i.group === "admin") && (
              <>
                <p className="px-3 pb-1 pt-4 text-xs font-medium text-fg-muted">Administration</p>
                <MenuList items={more.filter((i) => i.group === "admin")} onPick={go} />
              </>
            )}
          </SheetBody>
          <SheetFooter className="flex-col items-stretch gap-1 border-border px-3 pb-[calc(0.75rem+var(--safe-bottom))] pt-2">
            <MenuRow icon={<Settings aria-hidden />} label="Paramètres" onClick={() => go(() => router.push("/settings"))} />
            <MenuRow icon={<LogOut aria-hidden />} label="Se déconnecter" onClick={() => go(onSignOut)} className="hover:bg-danger-subtle hover:text-danger" />
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </>
  );
}

function MenuList({ items, onPick }: { items: NavTabItem[]; onPick: (onClick: () => void) => void }) {
  if (!items.length) return null;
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
  dot,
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
  /** A plain red dot: something inside needs attention, with no count. */
  dot?: boolean;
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
      <span className="relative grid size-6 place-items-center [&>svg]:size-5">
        {icon}
        {dot && <span className="absolute -right-1 -top-0.5 size-2.5 rounded-full bg-danger-solid ring-2 ring-surface" aria-hidden />}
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
