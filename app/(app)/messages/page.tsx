import type { Metadata } from "next";
import { Messaging } from "./Messaging";

export const metadata: Metadata = { title: "Messages · Hotel SES" };

export default function MessagesPage() {
  return <Messaging />;
}
