"use client";

import { useSyncExternalStore } from "react";
import { useSearchParams } from "next/navigation";
import { ButtonSkeleton, LinesSkeleton, PeriodSkeleton, RoomCardsSkeleton, SectionSkeleton, SelectSkeleton, times } from "@/components/features/skeletons/shapes";
import { PageStack } from "@/components/features/Panel";
import { Skeleton, SkeletonAvatar, SkeletonText } from "@/components/ui/skeleton";
import { TabBarSkeleton } from "@/components/ui/tab-bar";
import { SM_UP, useMediaQuery } from "@/hooks/useMediaQuery";
import { AGENDA_VIEW_COOKIE } from "@/lib/calendar";

const noSubscribe = () => () => {};
const savedView = () => document.cookie.match(new RegExp(`(?:^|; )${AGENDA_VIEW_COOKIE}=([^;]*)`))?.[1];

const WeekStripSkeleton = ({ compact = false }: { compact?: boolean }) => (
  <div className={compact ? "grid grid-cols-7 gap-1" : "grid grid-cols-7 gap-1.5 sm:gap-2"}>
    {times(7, (i) => (
      <span key={i} className={compact ? "flex min-h-16 flex-col items-center justify-center gap-0.5 rounded-lg border border-border" : "flex min-h-18 flex-col items-center gap-0.5 rounded-xl border border-border bg-surface py-2"}>
        <span className="text-xs">
          <SkeletonText className="w-4 sm:w-7" />
        </span>
        <span className="grid size-7 place-items-center text-base">
          <SkeletonText className="w-5" />
        </span>
        <span className="text-xs">
          <SkeletonText className="w-6 sm:w-12" />
        </span>
        {!compact && <span className="h-1.5" />}
      </span>
    ))}
  </div>
);

const AgendaMonthSkeleton = () => (
  <div className="@container">
    <div className="grid grid-cols-7 border-b border-border">
      {times(7, (i) => (
        <span key={i} className="grid place-items-center py-2 text-xs">
          <SkeletonText className="w-4 @xl:w-7" />
        </span>
      ))}
    </div>
    <div className="grid grid-cols-7">
      {times(35, (i) => (
        <span key={i} className="flex min-h-14 min-w-0 flex-col items-center gap-1 border-b border-border p-1 @xl:min-h-24 @xl:items-stretch @xl:border-r @xl:p-1.5 [&:nth-child(7n)]:border-r-0">
          <span className="grid size-7 place-items-center text-sm">
            <SkeletonText className="w-4" />
          </span>
          {i % 3 === 0 && (
            <span className="hidden px-1 text-xs @xl:block">
              <SkeletonText className="w-4/5" />
            </span>
          )}
        </span>
      ))}
    </div>
    <div className="mt-6 @xl:hidden">
      <SectionSkeleton>
        <LinesSkeleton count={2} trailing="badge" />
      </SectionSkeleton>
    </div>
  </div>
);

export function AgendaSkeleton({ editorial = false }: { editorial?: boolean }) {
  const asked = useSearchParams().get("view");
  const saved = useSyncExternalStore(noSubscribe, savedView, () => undefined);
  const month = (asked ?? (editorial ? "month" : saved)) === "month";
  return (
    <PageStack>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <PeriodSkeleton />
          <div className="ml-auto flex items-center gap-2">
            {!editorial && <ButtonSkeleton className="w-10 sm:w-24" />}
            <ButtonSkeleton className="w-10 min-[380px]:w-24" />
          </div>
        </div>
        <TabBarSkeleton tabs={2} picked={month ? 1 : 0} />
      </div>
      {month ? (
        <AgendaMonthSkeleton />
      ) : (
        <div className="flex flex-col gap-6">
          <WeekStripSkeleton />
          <SectionSkeleton title="w-28">
            <RoomCardsSkeleton count={2} lines={0} number="text-2xl leading-none" width="w-[5em]" />
          </SectionSkeleton>
          <SectionSkeleton title="w-44">
            <RoomCardsSkeleton count={3} number="text-2xl leading-none" width="w-[5em]" />
          </SectionSkeleton>
        </div>
      )}
    </PageStack>
  );
}

const PlanningWeekSkeleton = () => (
  <div className="@container">
    <div className="@xl:hidden">
      <div className="flex flex-col gap-4">
        <WeekStripSkeleton compact />
        <PlanningDaySkeleton />
      </div>
    </div>
    <div className="hidden text-sm @xl:block">
      <div className="grid grid-cols-[10rem_repeat(7,minmax(0,1fr))] border-b border-border @4xl:grid-cols-[13rem_repeat(7,minmax(0,1fr))]">
        <span />
        {times(7, (i) => (
          <span key={i} className="grid place-items-center py-2">
            <SkeletonText className="w-10" />
          </span>
        ))}
      </div>
      {times(12, (row) => (
        <div key={row} className="grid grid-cols-[10rem_repeat(7,minmax(0,1fr))] items-center border-b border-border @4xl:grid-cols-[13rem_repeat(7,minmax(0,1fr))]">
          <span className="flex min-w-0 items-center gap-2.5 py-2.5 pl-1 pr-3">
            <SkeletonAvatar size="sm" />
            <span className="min-w-0">
              <span className="block text-sm">
                <SkeletonText className="w-24" />
              </span>
              <span className="block text-xs">
                <SkeletonText className="w-20" />
              </span>
            </span>
          </span>
          {times(7, (i) => (
            <span key={i} className="grid place-items-center px-0.5">
              {(row + i) % 5 === 0 ? <SkeletonText className="w-9" /> : <Skeleton className="h-7 w-12 rounded-lg @4xl:w-24" />}
            </span>
          ))}
        </div>
      ))}
    </div>
  </div>
);

const PlanningDaySkeleton = () => (
  <div className="flex flex-col gap-6">
    <SectionSkeleton title="w-24">
      <LinesSkeleton count={9} avatar trailing="time" />
    </SectionSkeleton>
    <SectionSkeleton title="w-20">
      <LinesSkeleton count={3} avatar />
    </SectionSkeleton>
  </div>
);

const PlanningMonthSkeleton = () => (
  <div>
    <div className="grid grid-cols-7 gap-1 pb-1 text-xs">
      {times(7, (i) => (
        <span key={i} className="grid place-items-center">
          <SkeletonText className="w-6" />
        </span>
      ))}
    </div>
    <div className="grid grid-cols-7 gap-1">
      {times(35, (i) => (
        <span key={i} className="flex min-h-16 flex-col items-start gap-1 rounded-lg border border-border p-1.5 text-xs sm:min-h-20 sm:p-2">
          <span className="grid size-6 place-items-center">
            <SkeletonText className="w-4" />
          </span>
          <span>
            <SkeletonText className="w-5 sm:w-14" />
          </span>
        </span>
      ))}
    </div>
  </div>
);

export function PlanningSkeleton() {
  const wide = useMediaQuery(SM_UP, true);
  const view = useSearchParams().get("view") ?? (wide ? "week" : "day");
  return (
    <PageStack>
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <PeriodSkeleton />
          {view !== "month" && <ButtonSkeleton className="w-24 sm:w-44" />}
        </div>
        <TabBarSkeleton tabs={3} picked={["day", "week", "month"].indexOf(view)} />
        <SelectSkeleton />
      </div>
      {view === "month" ? <PlanningMonthSkeleton /> : view === "day" ? <PlanningDaySkeleton /> : <PlanningWeekSkeleton />}
    </PageStack>
  );
}
