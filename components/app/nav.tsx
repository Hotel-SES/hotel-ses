"use client";

import { useCallback, useEffect, useMemo, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { BedDouble, BrushCleaning, CalendarDays, CalendarRange, ChartColumn, ClipboardList, DoorOpen, LayoutDashboard, ListChecks, MessageSquareText, ScrollText, ShieldCheck, Users, UsersRound, Wrench } from "lucide-react";
import { barFor, navFor, routeFor, type AppRoute, type NavGroup, type NavIcon } from "@/lib/routes";
import type { Rights } from "@/lib/permissions";

export interface NavTabItem {
  id: string;
  label: string;
  /** Label for the mobile bottom bar when `label` is too long for its narrow tabs. */
  shortLabel?: string;
  /** A lucide icon element, e.g. <BedDouble aria-hidden /> */
  icon: ReactNode;
  /** Omitted or 0 hides the badge. */
  badge?: number;
  /** "alert" = something needs action (danger colour); "neutral" = informational count. */
  badgeTone?: "neutral" | "alert";
  /** Menu section (lib/routes.ts NAV_GROUPS). */
  group: NavGroup;
  onClick: () => void;
  isActive: boolean;
}

const ICONS: Record<NavIcon, ReactNode> = {
  dashboard: <LayoutDashboard aria-hidden />,
  rooms: <BedDouble aria-hidden />,
  requests: <ClipboardList aria-hidden />,
  staff: <Users aria-hidden />,
  analytics: <ChartColumn aria-hidden />,
  accounts: <UsersRound aria-hidden />,
  inventory: <DoorOpen aria-hidden />,
  access: <ShieldCheck aria-hidden />,
  activity: <ScrollText aria-hidden />,
  lists: <ListChecks aria-hidden />,
  maintenance: <Wrench aria-hidden />,
  housekeeping: <BrushCleaning aria-hidden />,
  calendar: <CalendarDays aria-hidden />,
  planning: <CalendarRange aria-hidden />,
  messages: <MessageSquareText aria-hidden />,
};

export type NavBadges = { attention: number; open: number; messages: number; calendar: number };

/**
 * The menu and the top-bar pages of an account (its rights), from the route table (lib/routes.ts):
 * each entry is a page, active when the URL is in it (detail pages included). Pages
 * are prefetched so switching is instant.
 */
export function useAppNav(rights: Rights, chef: boolean, badges: NavBadges) {
  const pathname = usePathname();
  const router = useRouter();
  const menu = useMemo(() => navFor(rights, chef), [rights, chef]);
  const bar = useMemo(() => barFor(rights), [rights]);
  const active = routeFor(pathname)?.path;

  useEffect(() => {
    [...menu, ...bar].forEach((r) => router.prefetch(r.path));
  }, [menu, bar, router]);

  const toItem = useCallback(
    (r: AppRoute): NavTabItem => ({
      id: r.path,
      label: r.nav!.label,
      shortLabel: r.nav!.shortLabel,
      icon: ICONS[r.nav!.icon],
      badge: r.nav!.badge ? badges[r.nav!.badge] : undefined,
      badgeTone: "alert" as const,
      group: r.nav!.group ?? "operations",
      isActive: r.path === active,
      onClick: () => router.push(r.path),
    }),
    [badges, active, router]
  );
  const items = useMemo(() => menu.map(toItem), [menu, toItem]);
  const barItems = useMemo(() => bar.map(toItem), [bar, toItem]);

  const title = [...menu, ...bar].find((r) => r.path === active)?.nav?.label ?? "";
  return { items, barItems, title, crumb: active ? crumbFor(pathname, active) : null };
}

/** A page below a menu entry (a request, a room, a conversation): its own name, for the breadcrumb. */
function crumbFor(pathname: string, base: string): { parent: string; label: string } | null {
  const rest = pathname.slice(base.length + 1);
  if (!rest) return null;
  const id = decodeURIComponent(rest.split("/")[0]);
  const label =
    base === "/requests" ? `Demande n° ${id}`
    : base === "/rooms" ? `Chambre ${id}`
    : base === "/messages" ? "Discussion"
    : base === "/staff" && id === "shifts" ? "Horaires"
    : null;
  return label ? { parent: base, label } : null;
}
