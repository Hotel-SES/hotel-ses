import { ThreadSkeleton } from "@/components/features/messages/MessagesSkeleton";
import { SkeletonRegion } from "@/components/features/skeletons/shapes";

export default function Loading() {
  return (
    <SkeletonRegion label="Chargement de la discussion…" className="contents">
      <ThreadSkeleton />
    </SkeletonRegion>
  );
}
