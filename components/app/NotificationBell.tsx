"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useSyncedState } from "@/hooks/useActions";
import { NOTIFICATIONS_SHOWN, safeLink, timeAgo, type NotificationLine } from "@/lib/notifications";
import { createClient } from "@/utils/supabase/client";
import { subscribeSignedIn } from "@/utils/supabase/realtime";
import { markNotificationsRead } from "@/app/notification-actions";
import { NotificationBell, type NotificationBellProps } from "@/components/ui/notification-bell";
import { useFlash } from "./notice";

interface NotificationsApi {
  unread: number;
  /** Props for easyui's NotificationBell (components/ui/notification-bell.tsx). */
  bell: Pick<NotificationBellProps, "notifications" | "onSelect" | "onMarkAsRead" | "onMarkAllAsRead" | "onOpenChange">;
}

const NotificationsContext = createContext<NotificationsApi | null>(null);

/** The unread count and the bell's data, for each bell (top bar, phone tab bar). */
export function useNotifications(): NotificationsApi {
  const api = useContext(NotificationsContext);
  if (!api) throw new Error("useNotifications needs <NotificationsProvider>");
  return api;
}

/**
 * The signed-in person's notifications, once for the whole shell: the list and the
 * count of unread ones, listened to once for both bells (the top bar on a computer,
 * the tab bar on a phone). New ones arrive live (the database sends each person only
 * their own) and show as a short message. Opening one marks it read and goes to its
 * page.
 */
export function NotificationsProvider({ staffId, notifications: fromServer, children }: { staffId: number | null; notifications: NotificationLine[]; children: ReactNode }) {
  const router = useRouter();
  const flash = useFlash();
  const [notifications, setNotifications] = useSyncedState(fromServer);
  // read when the list opens, so "il y a 5 min" is right without reading the clock while rendering
  const [now, setNow] = useState(0);
  const unread = notifications.filter((n) => !n.read_at).length;

  useEffect(() => {
    if (!staffId) return;
    const supabase = createClient();
    const build = () =>
      supabase
        .channel(`notifications-${staffId}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "notifications", filter: `staff_id=eq.${staffId}` }, (payload) => {
          const line = payload.new as NotificationLine;
          setNotifications((prev) => (prev.some((n) => n.id === line.id) ? prev : [line, ...prev].slice(0, NOTIFICATIONS_SHOWN)));
          flash("success", line.body ? `${line.title} : ${line.body}` : line.title);
        })
        // a notification withdrawn by the server (a resolve undone: lib/server/notify.ts).
        // Deletions cannot be filtered and carry only the id, so match on it.
        .on("postgres_changes", { event: "DELETE", schema: "public", table: "notifications" }, (payload) => {
          const id = (payload.old as { id?: number }).id;
          if (typeof id === "number") setNotifications((prev) => (prev.some((n) => n.id === id) ? prev.filter((n) => n.id !== id) : prev));
        });
    return subscribeSignedIn(supabase, build);
  }, [staffId, setNotifications, flash]);

  const markRead = useCallback(
    (ids?: number[]) => {
      const at = new Date().toISOString();
      setNotifications((prev) => prev.map((n) => (!n.read_at && (!ids || ids.includes(n.id)) ? { ...n, read_at: at } : n)));
      void markNotificationsRead(ids).then((res) => {
        if (!res.success) router.refresh(); // show the real state again
      });
    },
    [setNotifications, router]
  );

  const api = useMemo<NotificationsApi>(() => {
    const byId = (id: number | string) => notifications.find((n) => n.id === id);
    return {
      unread,
      bell: {
        notifications: notifications.map((n) => ({ id: n.id, title: n.title, body: n.body, read: !!n.read_at, timestamp: now ? timeAgo(n.created_at, now) : "" })),
        onSelect: (id) => {
          const line = byId(id);
          if (!line) return;
          if (!line.read_at) markRead([line.id]);
          const link = safeLink(line.link);
          if (link) router.push(link);
        },
        onMarkAsRead: (id) => markRead([id as number]),
        onMarkAllAsRead: () => markRead(),
        onOpenChange: (open) => open && setNow(Date.now()),
      },
    };
  }, [notifications, unread, now, markRead, router]);

  return (
    <NotificationsContext.Provider value={api}>
      {children}
    </NotificationsContext.Provider>
  );
}

/** The bell of the top bar (computer): easyui's NotificationBell, its panel under it. */
export function NotificationButton({ className }: { className?: string }) {
  const { bell } = useNotifications();
  return <NotificationBell {...bell} tour="bell" className={className} />;
}
