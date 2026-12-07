"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Bell, BellOff, CheckCheck } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/features/Panel";
import { useSyncedState } from "@/hooks/useActions";
import { NOTIFICATIONS_SHOWN, safeLink, timeAgo, type NotificationLine } from "@/lib/notifications";
import { cn } from "@/lib/utils";
import { createClient } from "@/utils/supabase/client";
import { subscribeSignedIn } from "@/utils/supabase/realtime";
import { markNotificationsRead } from "@/app/notification-actions";
import { Sheet, SheetBody, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { useFlash } from "./notice";

interface NotificationsApi {
  unread: number;
  /** Opens the drawer. */
  show: () => void;
  isOpen: boolean;
}

const NotificationsContext = createContext<NotificationsApi | null>(null);

/** The unread count and the drawer opener, for any button that opens the notifications. */
export function useNotifications(): NotificationsApi {
  const api = useContext(NotificationsContext);
  if (!api) throw new Error("useNotifications needs <NotificationsProvider>");
  return api;
}

export const unreadLabel = (unread: number) => (unread ? `Notifications : ${unread} non lue${unread > 1 ? "s" : ""}` : "Notifications");

/**
 * The signed-in person's notifications, once for the whole shell: the list, the
 * count of unread ones and the drawer. Several buttons open it (the top bar on a
 * computer, the tab bar on a phone) without each one listening on its own. New ones
 * arrive live (the database sends each person only their own) and show as a short
 * message. Opening one marks it read and goes to its page.
 */
export function NotificationsProvider({ staffId, notifications: fromServer, children }: { staffId: number | null; notifications: NotificationLine[]; children: ReactNode }) {
  const router = useRouter();
  const flash = useFlash();
  const [notifications, setNotifications] = useSyncedState(fromServer);
  const [open, setOpen] = useState(false);
  // read when the list opens, so "il y a 5 min" is right without reading the clock while rendering
  const [now, setNow] = useState(0);
  const unread = notifications.filter((n) => !n.read_at).length;

  useEffect(() => {
    if (!staffId) return;
    const supabase = createClient();
    const channel = supabase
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
    return subscribeSignedIn(supabase, channel);
  }, [staffId, setNotifications, flash]);

  const markRead = (ids?: number[]) => {
    const at = new Date().toISOString();
    setNotifications((prev) => prev.map((n) => (!n.read_at && (!ids || ids.includes(n.id)) ? { ...n, read_at: at } : n)));
    void markNotificationsRead(ids).then((res) => {
      if (!res.success) router.refresh(); // show the real state again
    });
  };

  const openOne = (line: NotificationLine) => {
    if (!line.read_at) markRead([line.id]);
    const link = safeLink(line.link);
    setOpen(false);
    if (link) router.push(link);
  };

  const show = useCallback(() => {
    setNow(Date.now());
    setOpen(true);
  }, []);
  const api = useMemo(() => ({ unread, show, isOpen: open }), [unread, show, open]);

  return (
    <NotificationsContext.Provider value={api}>
      {children}

      {/* A drawer from the right edge: the page stays in view beside it. */}
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent side="right" className="border-border bg-surface text-fg">
          <SheetHeader className="border-b border-border">
            <SheetTitle className="text-lg">Notifications</SheetTitle>
            <SheetDescription className="text-fg-muted">{unread ? `${unread} non lue${unread > 1 ? "s" : ""}` : "Tout est lu."}</SheetDescription>
          </SheetHeader>
          <SheetBody className="px-3 py-3">
            {notifications.length === 0 ? (
              <EmptyState icon={<BellOff />} title="Aucune notification" description="Ce qui vous concerne apparaît ici : une demande qu’on vous confie, un changement de vos horaires, un message." />
            ) : (
              <ul className="flex flex-col gap-1">
                {notifications.map((line) => (
                  <li key={line.id}>
                    <button
                      type="button"
                      onClick={() => openOne(line)}
                      className={cn("focus-ring flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition-colors hover:bg-surface-hover", !line.read_at && "bg-brand-subtle/50")}
                    >
                      <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", line.read_at ? "bg-transparent" : "bg-brand")} aria-hidden />
                      <span className="min-w-0 flex-1">
                        <span className={cn("block text-sm text-fg", !line.read_at && "font-semibold")}>
                          {line.title}
                          {!line.read_at && <span className="sr-only"> (non lue)</span>}
                        </span>
                        {line.body && <span className="block text-sm text-fg-secondary">{line.body}</span>}
                        <span className="mt-0.5 block text-xs text-fg-muted">{now ? timeAgo(line.created_at, now) : ""}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </SheetBody>
          {unread > 0 && (
            <SheetFooter className="border-border px-4 pb-[calc(1rem+var(--safe-bottom))]">
              <Button variant="outline" size="touch" className="w-full justify-center" onClick={() => markRead()} leftIcon={<CheckCheck className="size-4" aria-hidden />}>
                Tout marquer comme lu
              </Button>
            </SheetFooter>
          )}
        </SheetContent>
      </Sheet>
    </NotificationsContext.Provider>
  );
}

/** The bell of the top bar (computer). */
export function NotificationButton({ className }: { className?: string }) {
  const { unread, show } = useNotifications();
  return (
    <button
      type="button"
      onClick={show}
      data-tour="bell"
      aria-label={unreadLabel(unread)}
      aria-haspopup="dialog"
      title="Notifications"
      className={cn("focus-ring relative grid size-10 shrink-0 place-items-center rounded-lg text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg [&>svg]:size-5", className)}
    >
      <Bell aria-hidden />
      {unread > 0 && (
        <span className="absolute right-1 top-1 grid min-w-[1.125rem] place-items-center rounded-full bg-danger-solid px-1 text-[10px] font-semibold leading-[1.125rem] text-white tabular-nums" aria-hidden>
          {unread > 9 ? "9+" : unread}
        </span>
      )}
    </button>
  );
}

