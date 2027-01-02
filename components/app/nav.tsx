"use client";

import { useCallback, useEffect, useMemo, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { BedDouble, BrushCleaning, CalendarDays, CalendarRange, ChartColumn, ClipboardCheck, ClipboardList, ConciergeBell, DoorOpen, ExternalLink, Gift, KeyRound, LayoutDashboard, ListChecks, ListTodo, Megaphone, MessageSquareText, MessageSquareWarning, PackageSearch, ScrollText, ShieldCheck, Star, Users, UsersRound, Wrench } from "lucide-react";
import { barFor, linksFor, navFor, navSections, routeFor, type AppRoute, type NavGroup, type NavIcon } from "@/lib/routes";
import type { RequestKind } from "@/lib/request-kinds";
import type { Rights } from "@/lib/permissions";

export interface NavTabItem {
  id: string;
  label: string;
  shortLabel?: string;
  icon: ReactNode;
  badge?: number;
  badgeTone?: "neutral" | "alert";
  group?: NavGroup;
  onClick: () => void;
  isActive: boolean;
  children?: NavTabItem[];
}

const ICONS: Record<NavIcon, ReactNode> = {
  dashboard: <LayoutDashboard aria-hidden />,
  rooms: <BedDouble aria-hidden />,
  complaint: <MessageSquareWarning aria-hidden />,
  intervention: <Wrench aria-hidden />,
  demand: <ConciergeBell aria-hidden />,
  staff: <Users aria-hidden />,
  analytics: <ChartColumn aria-hidden />,
  accounts: <UsersRound aria-hidden />,
  inventory: <DoorOpen aria-hidden />,
  access: <ShieldCheck aria-hidden />,
  activity: <ScrollText aria-hidden />,
  lists: <ListChecks aria-hidden />,
  maintenance: <Wrench aria-hidden />,
  housekeeping: <BrushCleaning aria-hidden />,
  service: <ListTodo aria-hidden />,
  calendar: <CalendarDays aria-hidden />,
  planning: <CalendarRange aria-hidden />,
  messages: <MessageSquareText aria-hidden />,
  editorial: <Megaphone aria-hidden />,
  arrivals: <KeyRound aria-hidden />,
  guestServices: <Gift aria-hidden />,
  floorReport: <ClipboardList aria-hidden />,
  lostItems: <PackageSearch aria-hidden />,
  history: <ClipboardCheck aria-hidden />,
};

const REVIEWS_PATH = "/marketing/reviews";

export type NavBadges = { attention: number; arrivals: number; guestServices: number; floorReport: number; messages: number; calendar: number } & Record<RequestKind, number>;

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
      group: r.nav!.group,
      isActive: r.path === active,
      onClick: () => router.push(r.path),
    }),
    [badges, active, router]
  );
  const items = useMemo(() => menu.map(toItem), [menu, toItem]);
  const barItems = useMemo(() => bar.map(toItem), [bar, toItem]);
  const sections = useMemo(() => {
    const links = linksFor(rights).map((l): NavTabItem => ({ id: l.href, label: l.label, icon: <ExternalLink aria-hidden />, isActive: false, onClick: () => window.open(l.href, "_blank", "noopener,noreferrer") }));
    if (links.length) links.push({ id: REVIEWS_PATH, label: "Réclamations", icon: ICONS.complaint, isActive: active === REVIEWS_PATH, onClick: () => router.push(REVIEWS_PATH) });
    const marketing = items.filter((i) => i.group === "marketing");
    if (links.length) marketing.unshift({ id: "reviews", label: "Avis clients", icon: <Star aria-hidden />, isActive: false, onClick: () => {}, children: links });
    const own = marketing.length ? [{ title: "Marketing", items: marketing }] : [];
    const others = navSections(items.filter((i) => i.group !== "marketing"));
    return rights.role === "marketing" ? [...own, ...others] : [...others, ...own];
  }, [items, rights, active, router]);

  return { items, sections, barItems, title: routeFor(pathname)?.nav?.label ?? routeFor(pathname)?.title ?? "" };
}
