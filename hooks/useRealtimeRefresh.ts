"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/utils/supabase/client";
import { subscribeSignedIn } from "@/utils/supabase/realtime";
import { setRealtimeState } from "@/lib/connection";

const WARN_AFTER_MS = 8_000;

export function useRealtimeRefresh(channelName: string, tables: readonly string[], enabled: boolean) {
  const router = useRouter();
  const tableKey = tables.join(",");

  useEffect(() => {
    if (!enabled || !tableKey) return;
    const supabase = createClient();
    let disposed = false;
    let wasDown = false;
    let warn: ReturnType<typeof setTimeout> | undefined;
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
        if (wasDown) router.refresh();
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
