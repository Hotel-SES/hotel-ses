"use client";

import { createContext, useContext, useEffect, useMemo, useRef, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import { subscribeSignedIn } from "@/utils/supabase/realtime";
import { useSyncedState } from "@/hooks/useActions";
import { liveCounts, markCalendarSeen } from "@/app/badge-actions";

export interface LiveCounts {
  messages: number;
  calendar: number;
}

const LiveCountsContext = createContext<LiveCounts>({ messages: 0, calendar: 0 });

/** The top bar's live counts: unread messages, new reminders in the calendar. */
export const useLiveCounts = () => useContext(LiveCountsContext);

/**
 * Keeps the messages and calendar counts current without reloading the page. One
 * realtime channel per person: a message in one of my conversations, a read mark of
 * mine (another device), a reminder for me. Each event (a burst counts once) reads the
 * counts again from the server, which knows what is muted and what is seen; the
 * database sends me only rows I may read. The page's own data still comes from the
 * server (RealtimeRefresh), which also resets these counts to the server's.
 * On the calendar, new reminders are marked seen: the count clears where they show.
 */
export function LiveBadgesProvider({ staffId, messages, calendar, children }: { staffId: number | null; messages: number; calendar: number; children: ReactNode }) {
  const [liveMessages, setMessages] = useSyncedState(messages);
  const [liveCalendar, setCalendar] = useSyncedState(calendar);
  const pathname = usePathname();
  const onCalendar = pathname === "/calendar" || pathname.startsWith("/calendar/");
  const marking = useRef(false);

  useEffect(() => {
    if (!staffId) return;
    const supabase = createClient();
    let disposed = false;
    let wasDown = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const reread = () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const res = await liveCounts().catch(() => null);
        if (disposed || !res?.success) return;
        setMessages(res.data.messages);
        setCalendar(res.data.calendar);
      }, 150);
    };
    const mine = `staff_id=eq.${staffId}`;
    const build = () =>
      supabase
        .channel(`live-counts-${staffId}`)
        .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages" }, reread)
        .on("postgres_changes", { event: "*", schema: "public", table: "conversation_members", filter: mine }, reread)
        .on("postgres_changes", { event: "*", schema: "public", table: "reminders", filter: mine }, reread);
    const leave = subscribeSignedIn(supabase, build, (status) => {
      if (disposed) return;
      if (status === "SUBSCRIBED") {
        if (wasDown) reread(); // catch up on what came while disconnected
        wasDown = false;
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") wasDown = true;
    });
    return () => {
      disposed = true;
      clearTimeout(timer);
      leave();
    };
  }, [staffId, setMessages, setCalendar]);

  // the calendar on screen: what is new there is now seen
  useEffect(() => {
    if (!onCalendar || liveCalendar === 0 || marking.current) return;
    marking.current = true;
    void markCalendarSeen()
      .then((res) => res.success && setCalendar(0))
      .finally(() => {
        marking.current = false;
      });
  }, [onCalendar, liveCalendar, setCalendar]);

  const value = useMemo(() => ({ messages: liveMessages, calendar: liveCalendar }), [liveMessages, liveCalendar]);
  return <LiveCountsContext value={value}>{children}</LiveCountsContext>;
}
