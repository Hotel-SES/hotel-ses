import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Messaging } from "../Messaging";

export const metadata: Metadata = { title: "Messages · Hotel SES" };

export default async function ConversationPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!/^\d{1,15}$/.test(id)) notFound();
  return <Messaging conversationId={Number(id)} />;
}
