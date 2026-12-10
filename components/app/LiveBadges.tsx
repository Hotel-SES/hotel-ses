"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import type { RealtimeChannel } from "@supabase/supabase-js";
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

/** A meeting someone just started in one of my conversations: my app rings (meeting_start). */
export interface IncomingMeeting {
  /** Null: a planned meeting at its start, opened by the first who joins. */
  meetingId: number | null;
  conversationId: number;
  by: string;
  /** A planned meeting: its title and occurrence. */
  plan?: { eventId: number; occurrence: string; title: string };
}

const RingContext = createContext<{ ringing: IncomingMeeting | null; dismiss: () => void }>({ ringing: null, dismiss: () => {} });

/** The meeting ringing now, if any, and how to stop it (IncomingMeetingBanner). */
export const useRinging = () => useContext(RingContext);

/** How long a meeting rings before it gives up. */
const RING_MS = 45_000;

const OnlineContext = createContext<ReadonlySet<number>>(new Set());

/** The employees whose app is open and on screen now (the presence channel `online`). */
export const useOnline = () => useContext(OnlineContext);

/**
 * Keeps the messages and calendar counts current without reloading the page. My inbox
 * (a private broadcast channel, migration 20261209120000) says when my conversation list
 * changed; a second channel brings reminders for me. Each event (a burst counts once)
 * reads the counts again from the server, which knows what is muted and what is seen.
 * On the calendar, new reminders are marked seen: the count clears where they show.
 * Also who is online (useOnline), for the messenger.
 */
export function LiveBadgesProvider({ staffId, messages, calendar, children }: { staffId: number | null; messages: number; calendar: number; children: ReactNode }) {
  const [liveMessages, setMessages] = useSyncedState(messages);
  const [liveCalendar, setCalendar] = useSyncedState(calendar);
  const pathname = usePathname();
  const onCalendar = pathname === "/calendar" || pathname.startsWith("/calendar/");
  const marking = useRef(false);
  const [inbox, setInbox] = useState(0);
  const [online, setOnline] = useState<ReadonlySet<number>>(new Set());
  const [ringing, setRinging] = useState<IncomingMeeting | null>(null);

  // a ring stops by itself after a while
  useEffect(() => {
    if (!ringing) return;
    const timer = setTimeout(() => setRinging(null), RING_MS);
    return () => clearTimeout(timer);
  }, [ringing]);

  // « En ligne »: present on the channel while the app is on screen; hidden, it leaves
  useEffect(() => {
    if (!staffId) return;
    const supabase = createClient();
    let channel: RealtimeChannel | null = null;
    let joined = false;
    const show = () => {
      if (!channel || !joined) return;
      if (document.visibilityState === "visible") void channel.track({ staff_id: staffId });
      else void channel.untrack();
    };
    const build = () => {
      channel = supabase.channel("online", { config: { private: true, presence: { key: String(staffId) } } });
      const ch = channel;
      return ch.on("presence", { event: "sync" }, () => {
        const ids = Object.keys(ch.presenceState()).map(Number).filter(Number.isInteger);
        setOnline(new Set(ids));
      });
    };
    const leave = subscribeSignedIn(supabase, build, (status) => {
      joined = status === "SUBSCRIBED";
      show();
    });
    document.addEventListener("visibilitychange", show);
    return () => {
      document.removeEventListener("visibilitychange", show);
      leave();
    };
  }, [staffId]);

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
    const buildInbox = () =>
      supabase
        .channel(`inbox:${staffId}`, { config: { private: true } })
        .on("broadcast", { event: "conversations" }, () => reread(true))
        // the account changed (role, service, disabled): the page reads it again from the database
        .on("broadcast", { event: "account" }, () => window.location.reload())
        .on("broadcast", { event: "meeting" }, ({ payload }) => {
          const meetingId = Number(payload?.meeting_id);
          const conversationId = Number(payload?.conversation_id);
          if (Number.isInteger(meetingId) && Number.isInteger(conversationId)) setRinging({ meetingId, conversationId, by: String(payload?.by ?? "") });
        })
        .on("broadcast", { event: "meeting_planned" }, ({ payload }) => {
          const eventId = Number(payload?.event_id);
          const conversationId = Number(payload?.conversation_id);
          const occurrence = String(payload?.occurrence ?? "");
          if (Number.isInteger(eventId) && Number.isInteger(conversationId) && occurrence)
            setRinging({ meetingId: null, conversationId, by: "", plan: { eventId, occurrence, title: String(payload?.title ?? "") } });
        })
        .on("broadcast", { event: "meeting_ended" }, ({ payload }) => setRinging((r) => (r && r.meetingId === Number(payload?.meeting_id) ? null : r)));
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
  const ring = useMemo(() => ({ ringing, dismiss: () => setRinging(null) }), [ringing]);
  return (
    <LiveCountsContext value={value}>
      <OnlineContext value={online}>
        <RingContext value={ring}>{children}</RingContext>
      </OnlineContext>
    </LiveCountsContext>
  );
}
