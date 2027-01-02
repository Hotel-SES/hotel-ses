import { Line, Lines } from "@/components/features/PageParts";
import { SectionSkeleton, SkeletonRegion } from "@/components/features/skeletons/shapes";
import { Skeleton, SkeletonAvatar, SkeletonText } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <SkeletonRegion className="min-h-dvh">
      <div className="border-b border-border pt-[var(--safe-top)]">
        <div className="mx-auto flex h-14 w-full max-w-2xl items-center gap-4 px-4 md:px-6">
          <Skeleton className="size-5" />
          <span className="text-base">
            <SkeletonText className="w-24" />
          </span>
        </div>
      </div>
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-section px-page pt-section">
        <SectionSkeleton title="w-28">
          <Lines>
            <Line title={<SkeletonText className="w-16" />} trailing={<span className="grid h-10 place-items-center"><Skeleton className="h-5 w-24" /></span>} />
            <Line title={<SkeletonText className="w-16" />} detail={<SkeletonText className="w-60" />} trailing={<Skeleton className="h-6 w-11 rounded-full" />} />
          </Lines>
        </SectionSkeleton>
        <SectionSkeleton title="w-28">
          <Lines>
            <Line lead={<SkeletonAvatar />} title={<SkeletonText className="w-36" />} detail={<SkeletonText className="w-48" />} />
            <Line title={<SkeletonText className="w-28" />} trailing={<Skeleton className="size-4" />} />
            <Line title={<SkeletonText className="w-28" />} trailing={<Skeleton className="size-4" />} />
          </Lines>
        </SectionSkeleton>
      </div>
    </SkeletonRegion>
  );
}
