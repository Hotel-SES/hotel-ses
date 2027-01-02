"use client";

import { usePathname, useRouter } from "next/navigation";
import { DetailFrame, type DetailFrameKind } from "@/components/features/detail/DetailFrame";
import { BadgeSkeleton, ButtonSkeleton, LinesSkeleton, RoomCardSkeleton, SectionSkeleton, SkeletonRegion, times } from "@/components/features/skeletons/shapes";
import { useRights } from "@/components/app/RightsProvider";
import { SkeletonText } from "@/components/ui/skeleton";
import { can } from "@/lib/permissions";

const BigButton = () => <ButtonSkeleton size="lg" className="w-full" />;

const ButtonRow = () => (
  <div className="flex flex-col gap-2 border-b border-border px-1 py-2.5 text-sm">
    <SkeletonText className="w-28" />
    <ButtonSkeleton className="w-full" />
  </div>
);

export function RoomDetailSkeleton({ frame }: { frame: DetailFrameKind }) {
  const rights = useRights();
  const router = useRouter();
  const number = usePathname().split("/")[2];
  return (
    <DetailFrame
      frame={frame}
      view="room"
      wide
      placeholder
      title={number ? `Chambre ${decodeURIComponent(number)}` : "Chambre"}
      description={<SkeletonText className="w-32" />}
      onClose={() => (frame === "sheet" ? router.back() : router.push("/rooms"))}
      footer={can(rights, "requests.create") && <ButtonSkeleton className="w-48" />}
    >
      <SkeletonRegion label="Chargement de la chambre…" className="flex flex-col gap-5">
        <SectionSkeleton title="w-36">
          <ul className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {times(2, (i) => (
              <RoomCardSkeleton key={i} i={i} number="text-base" width="w-40" lines={2} footer={<BigButton />} />
            ))}
          </ul>
        </SectionSkeleton>
        <div className="grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2">
          <SectionSkeleton title="w-16">
            <LinesSkeleton count={3} trailing="button" />
          </SectionSkeleton>
          <SectionSkeleton title="w-24">
            <LinesSkeleton count={2} trailing="badge" />
          </SectionSkeleton>
        </div>
      </SkeletonRegion>
    </DetailFrame>
  );
}

export function RequestDetailSkeleton({ frame }: { frame: DetailFrameKind }) {
  const rights = useRights();
  const router = useRouter();
  const acts = can(rights, "requests.resolve");
  return (
    <DetailFrame
      frame={frame}
      view="details"
      wide
      placeholder
      title={<SkeletonText className="w-44" />}
      description={<SkeletonText className="w-20" />}
      onClose={() => (frame === "sheet" ? router.back() : router.push("/requests"))}
      footer={
        can(rights, "requests.edit") && (
          <>
            <ButtonSkeleton />
            <ButtonSkeleton />
          </>
        )
      }
    >
      <SkeletonRegion label="Chargement de la requête…" className="flex flex-col gap-5">
        <div>
          <div className="flex items-center justify-between gap-2">
            <span className="text-4xl leading-none">
              <SkeletonText className="w-24" />
            </span>
            <BadgeSkeleton />
          </div>
          <p className="mt-2.5 text-lg">
            <SkeletonText className="w-56" />
          </p>
          <p className="text-sm">
            <SkeletonText className="w-4/5" />
          </p>
        </div>
        {acts && (
          <div className="flex flex-col gap-2 sm:flex-row sm:[&>*]:flex-1">
            <BigButton />
            <BigButton />
          </div>
        )}
        <div className="grid grid-cols-1 gap-x-8 gap-y-5 sm:grid-cols-2">
          <SectionSkeleton title="w-16">
            <LinesSkeleton count={1} avatar />
            <LinesSkeleton count={2} />
            {rights.role === "admin" && <ButtonRow />}
            <ButtonRow />
          </SectionSkeleton>
          <SectionSkeleton title="w-12">
            <LinesSkeleton count={acts ? 1 : 2} avatar trailing="time" />
          </SectionSkeleton>
        </div>
      </SkeletonRegion>
    </DetailFrame>
  );
}
