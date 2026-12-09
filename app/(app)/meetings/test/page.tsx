import type { Metadata } from "next";
import { MeetingTest } from "@/components/features/meetings/MeetingTest";
import { requireRoute } from "@/lib/server/session";

export const metadata: Metadata = { title: "Essai de réunion · Hotel SES" };

/** One shared room to try video calls between two phones, before meetings are built. */
export default async function MeetingTestPage() {
  await requireRoute("/meetings/test");
  return <MeetingTest />;
}
