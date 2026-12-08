"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import { subscribeSignedIn } from "@/utils/supabase/realtime";
import { setRealtimeState } from "@/lib/connection";

// How long the channel may be down before staff are told. realtime-js tries again after
// 1 s, 2 s, then 5 s (RealtimeClient RECONNECT_INTERVALS), so a short drop (a phone waking
// up, a network switch) is back well within this and never shows a warning.
const WARN_AFTER_MS = 8_000;

/**
 * Keeps the open portal in sync with the database:
 * - re-renders the route (router.refresh) whenever a row changes in `tables`;
 * - reports the channel state, so the shell can warn when live updates stay down;
 * - refetches everything once the channel or the network comes back, so changes
 *   missed while disconnected are never left out.
 * No-op when the app is running on fallback data.
 */
export function useRealtimeRefresh(channelName: string, tables: readonly string[], enabled: boolean) {
  const router = useRouter();
  // Stable dependency for the effect, so callers can pass an inline array.
  const tableKey = tables.join(",");

  useEffect(() => {
    if (!enabled || !tableKey) return;
    const supabase = createClient();
    let disposed = false;
    let wasDown = false;
    let warn: ReturnType<typeof setTimeout> | undefined;
    // changes often come in bursts (a message, then everyone's read mark): one refresh for a burst
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 200);
    };

    const build = () => {
      let channel = supabase.channel(channelName);
      for (const table of tableKey.split(",")) {
        channel = channel.on("postgres_changes", { event: "*", schema: "public", table }, refresh);
      }
      return channel;
    };
    const leave = subscribeSignedIn(supabase, build, (status) => {
      if (disposed) return;
      if (status === "SUBSCRIBED") {
        clearTimeout(warn);
        warn = undefined;
        setRealtimeState("live");
        if (wasDown) router.refresh(); // catch up on what changed while disconnected
        wasDown = false;
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
        wasDown = true;
        warn ??= setTimeout(() => setRealtimeState("reconnecting"), WARN_AFTER_MS);
      }
    });

    const onOnline = () => router.refresh();
    window.addEventListener("online", onOnline);

    return () => {
      disposed = true;
      clearTimeout(timer);
      clearTimeout(warn);
      window.removeEventListener("online", onOnline);
      setRealtimeState("idle");
      leave();
    };
  }, [channelName, tableKey, enabled, router]);
}
