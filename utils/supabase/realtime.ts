import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";

type SubscribeCallback = NonNullable<Parameters<RealtimeChannel["subscribe"]>[0]>;

const REJOIN_AFTER_MS = [1_000, 2_000, 5_000, 10_000, 30_000];

export function subscribeSignedIn(supabase: SupabaseClient, build: () => RealtimeChannel, callback?: SubscribeCallback): () => void {
  let stopped = false;
  let channel: RealtimeChannel | null = null;
  let attempts = 0;
  let retry: ReturnType<typeof setTimeout> | undefined;

  const join = () => {
    clearTimeout(retry);
    retry = undefined;
    void supabase.realtime
      .setAuth()
      .catch((error: unknown) => console.error("Realtime: could not set the session token:", error))
      .then(() => {
        if (stopped) return;
        const current = build();
        channel = current;
        current.subscribe((status, error) => {
          if (stopped || channel !== current) return;
          if (status === "SUBSCRIBED") attempts = 0;
          if (status === "CHANNEL_ERROR") console.warn("Realtime: channel error, rejoining:", error);
          callback?.(status, error);
          if (status === "CLOSED") {
            channel = null;
            void supabase.removeChannel(current);
            retry = setTimeout(join, REJOIN_AFTER_MS[Math.min(attempts++, REJOIN_AFTER_MS.length - 1)]);
          }
        });
      });
  };

  const now = () => {
    if (stopped || retry === undefined || document.visibilityState !== "visible") return;
    join();
  };
  document.addEventListener("visibilitychange", now);
  window.addEventListener("online", now);

  join();

  return () => {
    stopped = true;
    clearTimeout(retry);
    document.removeEventListener("visibilitychange", now);
    window.removeEventListener("online", now);
    if (channel) void supabase.removeChannel(channel);
    channel = null;
  };
}
