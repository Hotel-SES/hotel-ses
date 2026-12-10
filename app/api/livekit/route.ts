import { webhookEvent } from "@/lib/server/livekit";
import { createAdminClient } from "@/utils/supabase/admin";

/**
 * LiveKit's webhook (set in the LiveKit project: Settings → Webhooks, this address):
 * when a meeting's room closes, the meeting ends. Signed with our key pair; anything
 * else is refused.
 */
export async function POST(request: Request) {
  const event = await webhookEvent(await request.text(), request.headers.get("authorization"));
  if (!event) return new Response("Invalid signature", { status: 401 });
  if (event.event === "room_finished" && event.room?.name) {
    const admin = createAdminClient();
    const { data: meeting } = await admin.from("meetings").select("id").eq("room", event.room.name).is("ended_at", null).maybeSingle();
    if (meeting) {
      const { error } = await admin.rpc("meeting_end", { p_meeting: meeting.id });
      if (error) {
        console.error("Failed to end a meeting from LiveKit's webhook:", error);
        return new Response("Not ended", { status: 500 });
      }
    }
  }
  return new Response(null, { status: 204 });
}
