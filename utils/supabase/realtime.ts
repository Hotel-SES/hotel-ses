import type { RealtimeChannel, SupabaseClient } from "@supabase/supabase-js";

type SubscribeCallback = Parameters<RealtimeChannel["subscribe"]>[0];

/**
 * Joins a realtime channel as the signed-in person. A channel's join carries the token
 * the socket holds at that moment (realtime-js RealtimeChannel.subscribe); joined before
 * the browser client has read its session, it joins without one, Realtime treats it as
 * signed out, the database's row rules hide every row, and no change ever arrives.
 * So the session's token is set first (the library's own path: realtime.setAuth() asks
 * the client for it), then the channel joins. Later token refreshes reach joined
 * channels through the client's auth events. Returns the cleanup for a useEffect.
 */
export function subscribeSignedIn(supabase: SupabaseClient, channel: RealtimeChannel, callback?: SubscribeCallback): () => void {
  let cancelled = false;
  void supabase.realtime
    .setAuth()
    .catch((error: unknown) => console.error("Realtime: could not set the session token:", error))
    .then(() => {
      if (!cancelled) channel.subscribe(callback);
    });
  return () => {
    cancelled = true;
    void supabase.removeChannel(channel);
  };
}
