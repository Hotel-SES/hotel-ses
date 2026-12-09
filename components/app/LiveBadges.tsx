"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import { subscribeSignedIn } from "@/utils/supabase/realtime";
import { useSyncedState } from "@/hooks/useActions";
import { liveCounts, markCalendarSeen } from "@/app/badge-actions";

export interface LiveCounts {
  messages: number;
  calendar: number;
  /** Goes up each time my conversation list changed (my inbox channel): the list reloads it. */
  inbox: number;
}

const LiveCountsContext = createContext<LiveCounts>({ messages: 0, calendar: 0, inbox: 0 });

/** The top bar's live counts: unread messages, new reminders in the calendar. */
export const useLiveCounts = () => useContext(LiveCountsContext);

/**
 * Keeps the messages and calendar counts current without reloading the page. My inbox
 * (a private broadcast channel, migration 20261209120000) says when my conversation list
 * changed; a second channel brings reminders for me. Each event (a burst counts once)
 * reads the counts again from the server, which knows what is muted and what is seen.
 * On the calendar, new reminders are marked seen: the count clears where they show.
 */
export function LiveBadgesProvider({ staffId, messages, calendar, children }: { staffId: number | null; messages: number; calendar: number; children: ReactNode }) {
  const [liveMessages, setMessages] = useSyncedState(messages);
  const [liveCalendar, setCalendar] = useSyncedState(calendar);
  const pathname = usePathname();
  const onCalendar = pathname === "/calendar" || pathname.startsWith("/calendar/");
  const marking = useRef(false);
  const [inbox, setInbox] = useState(0);

  useEffect(() => {
    if (!staffId) return;
    const supabase = createClient();
    let disposed = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let changed = false;
    const reread = (listChanged = false) => {
      clearTimeout(timer);
      if (listChanged) changed = true;
      timer = setTimeout(async () => {
        if (changed) setInbox((n) => n + 1);
        changed = false;
        const res = await liveCounts().catch(() => null);
        if (disposed || !res?.success) return;
        setMessages(res.data.messages);
        setCalendar(res.data.calendar);
      }, 150);
    };
    const mine = `staff_id=eq.${staffId}`;
    const build = () => supabase.channel(`live-counts-${staffId}`).on("postgres_changes", { event: "*", schema: "public", table: "reminders", filter: mine }, () => reread());
    const buildInbox = () => supabase.channel(`inbox:${staffId}`, { config: { private: true } }).on("broadcast", { event: "conversations" }, () => reread(true));
    // back after a disconnection: catch up on what came meanwhile
    const watch = (list: boolean) => {
      let wasDown = false;
      return (status: string) => {
        if (disposed) return;
        if (status === "SUBSCRIBED") {
          if (wasDown) reread(list);
          wasDown = false;
        } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") wasDown = true;
      };
    };
    const leave = subscribeSignedIn(supabase, build, watch(false));
    const leaveInbox = subscribeSignedIn(supabase, buildInbox, watch(true));
    return () => {
      disposed = true;
      clearTimeout(timer);
      leave();
      leaveInbox();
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

  const value = useMemo(() => ({ messages: liveMessages, calendar: liveCalendar, inbox }), [liveMessages, liveCalendar, inbox]);
  return <LiveCountsContext value={value}>{children}</LiveCountsContext>;
}
