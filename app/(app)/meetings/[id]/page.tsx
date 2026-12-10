import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import { MeetingStage } from "@/components/features/meetings/MeetingStage";
import { conversationTitle } from "@/lib/messages";
import { db } from "@/lib/server/actions-kit";
import { loadConversations } from "@/lib/server/messages";
import { requireRoute } from "@/lib/server/session";

export const metadata: Metadata = { title: "Réunion · Hotel SES" };

/**
 * A meeting's room (/meetings/<id>). Only whoever reads its conversation sees it
 * (row rules); joining is for its members (meeting_join). The call itself lives above
 * the pages (CallProvider), so leaving this page keeps it going.
 */
export default async function MeetingPage({ params }: { params: Promise<{ id: string }> }) {
  const session = await requireRoute("/meetings");
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  const supabase = await db();
  const { data: meeting } = await supabase.from("meetings").select("id, conversation_id, ended_at").eq("id", Number(id)).maybeSingle();
  if (!meeting) notFound();
  // over (an old alert, a shared link): its conversation, on the meeting's line
  if (meeting.ended_at !== null) {
    const { data: line } = await supabase.from("messages").select("id").eq("meeting_id", meeting.id).maybeSingle();
    redirect(`/messages/${meeting.conversation_id}${line ? `?m=${line.id}` : ""}`);
  }
  const conversation = (await loadConversations()).find((c) => c.id === meeting.conversation_id);
  return <MeetingStage meetingId={meeting.id} conversationId={meeting.conversation_id} title={conversation ? conversationTitle(conversation) : "Réunion"} me={{ name: session.displayName, username: session.username }} />;
}
