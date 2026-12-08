import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";

type SubscribeCallback = NonNullable<Parameters<RealtimeChannel["subscribe"]>[0]>;

// Waits before joining again after the server closed the channel: quick at first, then
// every 30 s, so a server that keeps refusing is not hammered.
const REJOIN_AFTER_MS = [1_000, 2_000, 5_000, 10_000, 30_000];

/**
 * Keeps a realtime channel joined as the signed-in person, for as long as the caller wants it.
 * `build` makes the channel with its listeners; it is called again for every new join.
 *
 * - Token first. A channel's join carries the token the socket holds at that moment
 *   (realtime-js RealtimeChannel.subscribe); joined before the browser client has read its
 *   session, it joins signed out, the row rules hide every row and no change ever arrives.
 *   So realtime.setAuth() (which asks the client for the session's token) runs before each join.
 * - Errors and timeouts: realtime-js joins again by itself (phoenix Channel rejoinTimer).
 * - Closed by the server (for example when the session's token expired while the tab slept):
 *   realtime-js drops the channel and never joins again (phoenix Channel onClose: rejoinTimer
 *   reset, socket.remove). Here a fresh channel is built and joined, with a fresh token,
 *   right away when the tab comes back or the network returns, else after REJOIN_AFTER_MS.
 *
 * `callback` gets every status, including CLOSED before each new join. Returns the cleanup
 * for a useEffect.
 */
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

  // back on screen or back online while waiting to join again: join now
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
