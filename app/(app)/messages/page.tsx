import type { Metadata } from "next";
import { NoConversation } from "@/components/features/messages/MessagesView";

export const metadata: Metadata = { title: "Messages · Hotel SES" };

/** /messages: the list (in the layout) and no conversation open yet. */
export default function MessagesPage() {
  return <NoConversation />;
}
