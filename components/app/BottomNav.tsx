"use client";

import type { ReactNode } from "react";
import { useRouter } from "next/navigation";
import { motion } from "framer-motion";
import { Bell, House, LogOut, Settings } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { HamburgerMenu } from "@/components/ui/hamburger-menu";
import { BellBadge, bellLabel, bellShake, NotificationBell } from "@/components/ui/notification-bell";
import { OriginDropdown } from "@/components/ui/origin-dropdown";
import { cn } from "@/lib/utils";
import { PHONE_PANEL_ABOVE_TAB_BAR, PHONE_PANEL_BELOW_TOP_BAR } from "@/lib/styles";
import { useNotifications } from "./NotificationBell";
import type { NavTabItem } from "./nav";

export function BottomNav({
  home,
  bar,
  placement = "fixed",
  hidden = false,
}: {
  home?: NavTabItem;
  bar: NavTabItem[];
  placement?: "fixed" | "static";
  hidden?: boolean;
}) {
  const { bell } = useNotifications();
  const tabs = (home ? 1 : 0) + bar.length + 1;

  return (
    <nav aria-label="Navigation" className={cn(placement === "fixed" ? "fixed inset-x-0 bottom-0" : "relative shrink-0", "z-40 print:hidden border-t border-border bg-surface pb-[var(--safe-bottom)] md:hidden", hidden && "hidden")}>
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
                ariaLabel={count ? `${item.label} : ${count} nouveau${count > 1 ? "x" : ""}` : item.label}
                badge={count}
                tour={item.id.slice(1)}
              />
            </li>
          );
        })}
        <li>
          <NotificationBell
            {...bell}
            panelClassName={PHONE_PANEL_ABOVE_TAB_BAR}
            renderTrigger={({ open, toggle, unread, shaking, panelId }) => (
              <Tab
                active={open}
                onClick={toggle}
                icon={
                  <motion.span animate={shaking ? bellShake : {}} transition={{ duration: 0.5, ease: "easeInOut" }} className="grid place-items-center">
                    <Bell aria-hidden />
                  </motion.span>
                }
                label="Notifications"
                ariaLabel={bellLabel(unread)}
                badge={unread}
                tour="bell"
                expanded={open}
                controls={panelId}
              />
            )}
          />
        </li>
      </ul>
    </nav>
  );
}

export function MenuButton({
  menu,
  user,
  who,
  onSignOut,
  settingsActive,
  className,
}: {
  menu: { title?: string; items: NavTabItem[] }[];
  user: { name: string; avatar: string | null };
  who: ReactNode;
  onSignOut: () => void;
  settingsActive?: boolean;
  className?: string;
}) {
  const router = useRouter();
  const needsAttention = menu.flatMap((s) => s.items).some((i) => i.badgeTone === "alert" && !!i.badge);

  return (
    <OriginDropdown
      align="end"
      panelRole="region"
      panelLabel="Menu"
      className={className}
      panelClassName={cn(PHONE_PANEL_BELOW_TOP_BAR, "flex flex-col overflow-hidden")}
      trigger={({ open, setOpen, panelId }) => (
        <span className="relative inline-grid">
          <HamburgerMenu
            isOpen={open}
            onChange={setOpen}
            label={needsAttention ? "menu (des éléments à traiter)" : "menu"}
            aria-controls={panelId}
            data-tour="menu"
            title="Menu"
          />
          {needsAttention && !open && <span className="pointer-events-none absolute right-0.5 top-0.5 size-2.5 rounded-full bg-danger-solid ring-2 ring-bg" aria-hidden />}
        </span>
      )}
    >
      {({ close }) => {
        const go = (onClick: () => void) => {
          close();
          onClick();
        };
        return (
          <>
            <button
              type="button"
              onClick={() => go(() => router.push("/settings"))}
              aria-label={`Votre compte : ${user.name}, Paramètres`}
              className="focus-ring flex shrink-0 items-center gap-3 border-b border-border px-4 py-3 text-left transition-colors hover:bg-surface-hover"
            >
              <Avatar src={user.avatar} name={user.name} size="md" />
              {who}
            </button>
            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2">
              {menu.map((section) => (
                <section key={section.title ?? ""} aria-label={section.title}>
                  {section.title && <p className="px-3 pb-1 pt-3 text-xs font-medium text-fg-muted">{section.title}</p>}
                  <MenuList items={section.items} onPick={go} />
                </section>
              ))}
            </div>
            <div className="flex shrink-0 flex-col gap-1 border-t border-border p-2">
              <MenuRow icon={<Settings aria-hidden />} label="Paramètres" active={!!settingsActive} onClick={() => go(() => router.push("/settings"))} />
              <MenuRow icon={<LogOut aria-hidden />} label="Se déconnecter" onClick={() => go(onSignOut)} className="hover:bg-danger-subtle hover:text-danger" />
            </div>
          </>
        );
      }}
    </OriginDropdown>
  );
}

function MenuList({ items, onPick }: { items: NavTabItem[]; onPick: (onClick: () => void) => void }) {
  return (
    <ul className="flex flex-col gap-1">
      {items.map((item) => (
        <li key={item.id}>
          {item.children ? (
            <>
              <p className="flex min-h-10 items-center gap-3 px-3 text-sm font-medium text-fg [&_svg]:size-5">
                {item.icon}
                {item.label}
              </p>
              <div className="ml-[22px] border-l border-border pl-2">
                <MenuList items={item.children} onPick={onPick} />
              </div>
            </>
          ) : (
            <MenuRow icon={item.icon} label={item.label} active={item.isActive} badge={item.badgeTone === "alert" ? item.badge : undefined} onClick={() => onPick(item.onClick)} />
          )}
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
  expanded,
  controls,
  tour,
}: {
  active: boolean;
  onClick: () => void;
  icon: ReactNode;
  label: string;
  ariaLabel: string;
  badge?: number;
  expanded?: boolean;
  controls?: string;
  tour?: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={ariaLabel}
      aria-current={active && expanded === undefined ? "page" : undefined}
      aria-expanded={expanded}
      aria-controls={controls}
      data-tour={tour}
      className={cn(
        "focus-ring relative flex min-h-16 w-full flex-col items-center justify-center gap-1 text-xs font-medium transition-colors",
        active ? "text-brand" : "text-fg-muted hover:text-fg"
      )}
    >
      <span className="relative grid size-6 place-items-center [&_svg]:size-5">
        {icon}
        <BellBadge unread={badge ?? 0} className="-right-2.5 -top-1.5" />
      </span>
      <span className="max-w-full truncate px-1">{label}</span>
    </button>
  );
}
