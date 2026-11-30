import { MessagesSkeleton } from "@/components/features/messages/MessagesSkeleton";

/** The messenger's list while it loads. */
export default function Loading() {
  return <MessagesSkeleton thread={false} />;
}
