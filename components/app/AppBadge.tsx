"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useNotifications } from "./NotificationBell";
import { PRINTING } from "@/lib/theme";

type BadgeNavigator = Navigator & { setAppBadge?: (count?: number) => Promise<void>; clearAppBadge?: () => Promise<void> };

/**
 * What is waiting, outside the page: unread messages and notifications, on the
 * installed app's icon (where the device supports app badges) and at the start of
 * the browser tab's title, « (3) Messages · Hôtel Méditerranée ». Nothing is shown at zero.
 */
export function AppBadge({ messages }: { messages: number }) {
  const { unread } = useNotifications();
  const pathname = usePathname();
  const count = messages + unread;

  useEffect(() => {
    const nav = navigator as BadgeNavigator;
    // unsupported, or refused by the device: the count stays in the app only
    if (count > 0) nav.setAppBadge?.(count).catch(() => {});
    else nav.clearAppBadge?.().catch(() => {});
  }, [count]);

  // each page sets its own title: put the count back in front after every change of page
  useEffect(() => {
    const apply = () => {
      // while a report prints, the title is the PDF's file name (components/features/PrintReport.tsx)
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
