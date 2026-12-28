import type { Metadata } from "next";
import { NoConversation } from "@/components/features/messages/MessagesView";

export const metadata: Metadata = { title: "Messages" };

export default function MessagesPage() {
  return <NoConversation />;
}
