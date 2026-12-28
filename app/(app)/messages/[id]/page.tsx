import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ThreadView } from "@/components/features/messages/MessagesView";
import { loadConversations, loadThread } from "@/lib/server/messages";
import { requireRoute } from "@/lib/server/session";

export const metadata: Metadata = { title: "Messages" };

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  await requireRoute("/messages");
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  const conversationId = Number(id);
  const [conversations, thread] = await Promise.all([loadConversations(), loadThread(conversationId)]);
  const conversation = conversations.find((c) => c.id === conversationId);
  if (!conversation || !thread) notFound();
  return <ThreadView thread={{ conversation, ...thread }} />;
}
