import { ThreadSkeleton } from "@/components/features/messages/MessagesSkeleton";

/** A conversation while it loads: only the right-hand side; the list stays. */
export default function Loading() {
  return <ThreadSkeleton />;
}
