"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Bell, BellOff, CheckCheck, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { motionTransitions } from "@/lib/motion-tokens";

export interface BellNotification {
  id: string | number;
  title: string;
  body?: string | null;
  timestamp: string;
  read: boolean;
}

export interface BellTriggerProps {
  open: boolean;
  toggle: () => void;
  unread: number;
  shaking: boolean;
  panelId: string;
}

export interface NotificationBellProps {
  notifications: BellNotification[];
  onSelect: (id: BellNotification["id"]) => void;
  onMarkAsRead: (id: BellNotification["id"]) => void;
  onMarkAllAsRead?: () => void;
  onOpenChange?: (open: boolean) => void;
  renderTrigger?: (props: BellTriggerProps) => ReactNode;
  className?: string;
  panelClassName?: string;
  tour?: string;
}

export const unreadText = (n: number) => `${n} non lue${n > 1 ? "s" : ""}`;
export const bellLabel = (n: number) => (n ? `Notifications : ${unreadText(n)}` : "Notifications");

export const bellShake = { rotate: [0, -12, 10, -8, 6, -2, 0] };

export function NotificationBell({ notifications, onSelect, onMarkAsRead, onMarkAllAsRead, onOpenChange, renderTrigger, className, panelClassName, tour }: NotificationBellProps) {
  const [open, setOpenState] = useState(false);
  const [shaking, setShaking] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const panelId = useId();
  const unread = notifications.filter((n) => !n.read).length;

  const setOpen = useCallback(
    (next: boolean) => {
      setOpenState(next);
      onOpenChange?.(next);
    },
    [onOpenChange]
  );
  const toggle = useCallback(() => setOpen(!open), [open, setOpen]);

  const prevUnread = useRef(unread);
  useEffect(() => {
    const rose = unread > prevUnread.current;
    prevUnread.current = unread;
    if (!rose) return;
    setShaking(true);
    const timer = setTimeout(() => setShaking(false), 600);
    return () => clearTimeout(timer);
  }, [unread]);

  useEffect(() => {
    if (!open) return;
    const onDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      rootRef.current?.querySelector<HTMLElement>("[aria-controls]")?.focus();
    };
    document.addEventListener("pointerdown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open, setOpen]);

  return (
    <div ref={rootRef} className={cn("relative", className)}>
      {renderTrigger ? (
        renderTrigger({ open, toggle, unread, shaking, panelId })
      ) : (
        <motion.button
          type="button"
          onClick={toggle}
          animate={shaking ? bellShake : {}}
          transition={{ duration: 0.5, ease: "easeInOut" }}
          whileTap={{ scale: 0.95 }}
          aria-expanded={open}
          aria-controls={panelId}
          aria-label={bellLabel(unread)}
          title="Notifications"
          data-tour={tour}
          className={cn(
            "focus-ring relative grid size-10 shrink-0 cursor-pointer place-items-center rounded-lg transition-colors [&>svg]:size-5",
            open ? "bg-surface-hover text-fg" : "text-fg-muted hover:bg-surface-hover hover:text-fg"
          )}
        >
          <Bell aria-hidden />
          <BellBadge unread={unread} className="right-0.5 top-0.5" />
        </motion.button>
      )}

      <AnimatePresence>
        {open && (
          <motion.div
            id={panelId}
            role="region"
            aria-label="Notifications"
            initial={{ opacity: 0, y: 8, scale: 0.95 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 8, scale: 0.95 }}
            transition={motionTransitions.springSnappy}
            className={cn(
              "z-50 flex flex-col overflow-hidden rounded-xl border border-border bg-surface/95 text-fg shadow-float backdrop-blur-xl",
              panelClassName ?? "absolute right-0 top-full mt-2 max-h-[min(32rem,calc(100dvh-6rem))] w-96 origin-top-right"
            )}
          >
            <div className="flex items-center justify-between gap-2 border-b border-border bg-surface-raised px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="text-sm font-semibold">Notifications</span>
                {unread > 0 && <span className="rounded-full border border-danger/20 bg-danger-subtle px-1.5 py-0.5 text-xs font-medium text-danger tabular-nums">{unreadText(unread)}</span>}
              </div>
              <div className="flex items-center gap-1">
                {unread > 0 && onMarkAllAsRead && (
                  <button type="button" onClick={onMarkAllAsRead} className="focus-ring flex min-h-9 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-xs font-medium text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg">
                    <CheckCheck className="size-4" aria-hidden />
                    Tout lire
                  </button>
                )}
                <button type="button" onClick={() => setOpen(false)} aria-label="Fermer les notifications" className="focus-ring grid size-9 cursor-pointer place-items-center rounded-lg text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg">
                  <X className="size-4" aria-hidden />
                </button>
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
              {notifications.length === 0 ? (
                <div className="px-6 py-10 text-center">
                  <BellOff className="mx-auto mb-3 size-6 text-fg-subtle" aria-hidden />
                  <p className="text-sm font-medium">Aucune notification</p>
                  <p className="mt-1 text-sm text-fg-muted">Un travail qu’on vous affecte, un changement d’horaire, un message : tout arrive ici.</p>
                </div>
              ) : (
                <ul className="divide-y divide-border">
                  {notifications.map((item) => (
                    <motion.li key={item.id} initial={{ opacity: 0 }} animate={{ opacity: 1 }} className={cn("flex items-start transition-colors", !item.read && "bg-surface-raised")}>
                      <button
                        type="button"
                        onClick={() => {
                          setOpen(false);
                          onSelect(item.id);
                        }}
                        className="focus-ring flex min-w-0 flex-1 cursor-pointer items-start gap-3 px-4 py-3 text-left transition-colors hover:bg-surface-hover"
                      >
                        <span className={cn("mt-1.5 size-2 shrink-0 rounded-full", item.read ? "bg-transparent" : "animate-pulse bg-danger-solid motion-reduce:animate-none")} aria-hidden />
                        <span className="min-w-0 flex-1">
                          <span className={cn("block text-sm leading-snug", item.read ? "text-fg-secondary" : "font-semibold text-fg")}>
                            {item.title}
                            {!item.read && <span className="sr-only"> (non lue)</span>}
                          </span>
                          {item.body && <span className="mt-0.5 block text-sm leading-snug text-fg-secondary">{item.body}</span>}
                          <span className="mt-1 block text-xs text-fg-muted">{item.timestamp}</span>
                        </span>
                      </button>
                      {!item.read && (
                        <button
                          type="button"
                          onClick={() => onMarkAsRead(item.id)}
                          title="Marquer comme lue"
                          aria-label={`Marquer comme lue : ${item.title}`}
                          className="focus-ring m-1.5 grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg"
                        >
                          <CheckCheck className="size-4" aria-hidden />
                        </button>
                      )}
                    </motion.li>
                  ))}
                </ul>
              )}
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function BellBadge({ unread, className }: { unread: number; className?: string }) {
  return (
    <AnimatePresence>
      {unread > 0 && (
        <motion.span
          initial={{ scale: 0, opacity: 0 }}
          animate={{ scale: 1, opacity: 1 }}
          exit={{ scale: 0, opacity: 0 }}
          transition={motionTransitions.springSnappy}
          className={cn("absolute grid h-[18px] min-w-[18px] place-items-center rounded-full bg-danger-solid px-1 text-xs font-semibold leading-none text-white tabular-nums ring-2 ring-bg", className)}
          aria-hidden
        >
          {unread > 99 ? "99+" : unread}
        </motion.span>
      )}
    </AnimatePresence>
  );
}
