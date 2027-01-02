import { SearchSkeleton, times } from "@/components/features/skeletons/shapes";
import { Skeleton, SkeletonAvatar, SkeletonText } from "@/components/ui/skeleton";
import { TabBarSkeleton } from "@/components/ui/tab-bar";
import { cn } from "@/lib/utils";

const TITLES = ["w-32", "w-40", "w-28", "w-36"];
const PREVIEWS = ["w-4/5", "w-3/5", "w-2/3", "w-11/12"];

const ListTitle = ({ className }: { className: string }) => (
  <div className="px-2 pb-1 pt-4 text-base">
    <SkeletonText className={className} />
  </div>
);

export function ConversationRowsSkeleton({ count }: { count: number }) {
  return times(count, (i) => (
    <div key={i} className="flex h-[4.5rem] items-center gap-3 px-2">
      <Skeleton className="size-12 shrink-0 rounded-full" />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5 text-sm">
        <span className="flex items-baseline justify-between gap-2">
          <SkeletonText className={TITLES[i % TITLES.length]} />
          <span className="shrink-0 text-xs">
            <SkeletonText className="w-9" />
          </span>
        </span>
        <span>
          <SkeletonText className={PREVIEWS[i % PREVIEWS.length]} />
        </span>
      </span>
    </div>
  ));
}

export const MeetingRowsSkeleton = () => (
  <>
    <ListTitle className="w-20" />
    <ConversationRowsSkeleton count={2} />
    <ListTitle className="w-20" />
    <ConversationRowsSkeleton count={4} />
  </>
);

export const FoundMessagesSkeleton = () =>
  times(3, (i) => (
    <div key={i} className="flex flex-col gap-0.5 px-3 py-2.5 text-sm">
      <span className="flex items-baseline justify-between gap-2">
        <SkeletonText className={TITLES[i]} />
        <span className="shrink-0 text-xs">
          <SkeletonText className="w-9" />
        </span>
      </span>
      <SkeletonText className={PREVIEWS[i]} />
    </div>
  ));

export function MessagesSkeleton({ thread }: { thread: boolean }) {
  return (
    <div className={cn("grid min-h-0 flex-1 grid-cols-1 overflow-hidden bg-bg pt-[var(--safe-top)] xl:grid-cols-[23.25rem_minmax(0,1fr)] md:pt-0", thread && "pb-[var(--safe-bottom)]")}>
      <div className={cn("min-h-0 flex-col overflow-hidden border-border xl:flex xl:border-r", thread ? "hidden" : "flex")}>
        <div className="flex h-16 shrink-0 items-center gap-2 px-4 md:h-[4.5rem]">
          <span className="min-w-0 flex-1 text-lg md:hidden">
            <SkeletonText className="w-28" />
          </span>
          <span className="hidden min-w-0 flex-1 md:block [&>span]:h-10">
            <SearchSkeleton filter={false} />
          </span>
          <Skeleton className="size-10 shrink-0 rounded-lg" />
        </div>
        <div className="px-4 pb-3 md:hidden [&>span]:h-10">
          <SearchSkeleton filter={false} />
        </div>
        <div className="px-4 pb-1">
          <TabBarSkeleton tabs={3} />
        </div>
        <div className="px-2">
          <ConversationRowsSkeleton count={9} />
        </div>
      </div>
      <div className={cn("min-h-0 flex-col xl:flex", thread ? "flex" : "hidden")}>{thread ? <ThreadSkeleton /> : <NoConversationSkeleton />}</div>
    </div>
  );
}

const NoConversationSkeleton = () => (
  <div className="grid flex-1 place-items-center p-6">
    <div className="flex w-full max-w-md flex-col items-center">
      <Skeleton className="size-20 rounded-full" />
      <div className="mt-6 text-2xl">
        <SkeletonText className="w-60" />
      </div>
      <div className="mt-3 flex w-full flex-col items-center text-sm">
        <SkeletonText className="w-96" />
        <SkeletonText className="w-80" />
      </div>
    </div>
  </div>
);

const BUBBLES = [
  ["self-start", "w-3/5", "h-14"],
  ["self-end", "w-2/5", "h-10"],
  ["self-start", "w-1/2", "h-10"],
  ["self-end", "w-1/2", "h-16"],
  ["self-start", "w-2/5", "h-10"],
];

export function BubblesSkeleton({ count = BUBBLES.length }: { count?: number }) {
  return BUBBLES.slice(0, count).map(([side, width, height], i) => <Skeleton key={i} className={cn("max-w-md rounded-2xl", side, width, height)} />);
}

export function ThreadSkeleton() {
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-16 shrink-0 items-center gap-2 border-b border-border px-2 md:h-[4.5rem] md:gap-3 md:px-4">
        <span className="grid size-10 shrink-0 place-items-center xl:hidden">
          <Skeleton className="size-5" />
        </span>
        <SkeletonAvatar />
        <div className="min-w-0 flex-1">
          <div className="text-base leading-tight">
            <SkeletonText className="w-36" />
          </div>
          <div className="text-sm leading-tight">
            <SkeletonText className="w-24" />
          </div>
        </div>
        <div className="flex shrink-0 md:gap-1">
          {times(3, (i) => (
            <span key={i} className="grid size-10 place-items-center">
              <Skeleton className="size-5" />
            </span>
          ))}
        </div>
      </div>
      <div className="flex min-h-0 flex-1 flex-col justify-end gap-3 overflow-hidden px-3 py-3 md:px-[5%]">
        <BubblesSkeleton />
      </div>
      <div className="shrink-0 px-3 pb-3 pt-1 md:px-4 md:pb-4">
        <div className="flex min-h-12 items-center gap-3 rounded-2xl border border-border-strong bg-bg px-4 text-sm">
          <Skeleton className="size-5" />
          <Skeleton className="size-5" />
          <SkeletonText className="w-32" />
        </div>
      </div>
    </div>
  );
}
