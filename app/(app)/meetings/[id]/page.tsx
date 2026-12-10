import { notFound, redirect } from "next/navigation";
import { db } from "@/lib/server/actions-kit";
import { requireRoute } from "@/lib/server/session";

/**
 * A meeting's link (/meetings/<id>: shared, or a phone alert). Meetings happen in their
 * conversation: a live one opens its preparation there (?join=), an ended one its line (?m=).
 * Only whoever reads the conversation finds it (row rules).
 */
export default async function MeetingPage({ params }: { params: Promise<{ id: string }> }) {
  await requireRoute("/meetings");
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  const supabase = await db();
  const { data: meeting } = await supabase.from("meetings").select("id, conversation_id, ended_at").eq("id", Number(id)).maybeSingle();
  if (!meeting) notFound();
  if (meeting.ended_at === null) redirect(`/messages/${meeting.conversation_id}?join=${meeting.id}`);
  const { data: line } = await supabase.from("messages").select("id").eq("meeting_id", meeting.id).maybeSingle();
  redirect(`/messages/${meeting.conversation_id}${line ? `?m=${line.id}` : ""}`);
}
