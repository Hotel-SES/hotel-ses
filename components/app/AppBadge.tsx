"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useNotifications } from "./NotificationBell";
import { PRINTING } from "@/lib/theme";

type BadgeNavigator = Navigator & { setAppBadge?: (count?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };

export function AppBadge({ messages }: { messages: number }) {
  const { unread } = useNotifications();
  const pathname = usePathname();
  const count = messages + unread;

  useEffect(() => {
    const nav = navigator as BadgeNavigator;
    if (count > 0) nav.setAppBadge?.(count).catch(() => {});
    else nav.clearAppBadge?.().catch(() => {});
  }, [count]);

  useEffect(() => {
    const apply = () => {
      if (document.documentElement.hasAttribute(PRINTING)) return;
      const base = document.title.replace(/^\(\d+\+?\) /, "");
      const next = count > 0 ? `(${count > 99 ? "99+" : count}) ${base}` : base;
      if (document.title !== next) document.title = next;
    };
    apply();
    const titleElement = document.querySelector("title");
    if (!titleElement) return;
    const observer = new MutationObserver(apply);
    observer.observe(titleElement, { childList: true, characterData: true, subtree: true });
    return () => observer.disconnect();
  }, [count, pathname]);

  return null;
}
