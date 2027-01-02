import type { ReactNode } from "react";
import { Card, CardGrid, Figure, Figures, Line, Lines, PersonRow, Section, SummaryLine } from "@/components/features/PageParts";
import { Skeleton, SkeletonAvatar, SkeletonText } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils";

const WIDTHS = ["w-32", "w-44", "w-36", "w-28", "w-40"];
const LONG_WIDTHS = ["w-4/5", "w-3/5", "w-11/12", "w-2/3", "w-3/4"];

const widthAt = (i: number) => WIDTHS[i % WIDTHS.length];
const longWidthAt = (i: number) => LONG_WIDTHS[i % LONG_WIDTHS.length];

export const times = (count: number, draw: (i: number) => ReactNode) => Array.from({ length: count }, (_, i) => draw(i));

export function SkeletonRegion({ label = "Chargement…", className, children }: { label?: string; className?: string; children: ReactNode }) {
  return (
    <div role="status" aria-busy="true" className={className}>
      <span className="sr-only">{label}</span>
      <div aria-hidden inert className="contents">
        {children}
      </div>
    </div>
  );
}

const BUTTON = { sm: "h-8 rounded-md", touch: "h-10 rounded-lg", lg: "h-12 rounded-lg" } as const;

export function ButtonSkeleton({ size = "touch", className = "w-28" }: { size?: keyof typeof BUTTON; className?: string }) {
  return <Skeleton className={cn("shrink-0", BUTTON[size], className)} />;
}

export const BadgeSkeleton = ({ className = "w-20" }: { className?: string }) => <Skeleton className={cn("h-6 shrink-0 rounded-full", className)} />;

export const TimeSkeleton = () => (
  <span className="shrink-0 text-sm">
    <SkeletonText className="w-10" />
  </span>
);

export const SummarySkeleton = ({ action, className = "w-40" }: { action?: ReactNode; className?: string }) => (
  <SummaryLine action={action}>
    <SkeletonText className={className} />
  </SummaryLine>
);

const FieldBox = ({ className }: { className?: string }) => (
  <span className={cn("flex h-11 items-center gap-2 rounded-lg border border-border-strong bg-surface px-3 text-sm", className)}>
    <Skeleton className="size-4 shrink-0 rounded-full" />
    <SkeletonText className="w-32" />
  </span>
);

export const SearchSkeleton = ({ filter = true }: { filter?: boolean }) =>
  filter ? (
    <div className="flex w-full gap-2">
      <FieldBox className="min-w-0 flex-1 md:h-10" />
      <ButtonSkeleton className="h-11 w-[5.4rem] md:h-10" />
    </div>
  ) : (
    <FieldBox />
  );

export const SelectSkeleton = ({ className = "w-full md:h-10 md:w-52" }: { className?: string }) => <FieldBox className={className} />;

export const FieldSkeleton = ({ className }: { className?: string }) => (
  <div className="flex min-w-0 flex-col gap-1.5">
    <span className="text-sm">
      <SkeletonText className="w-40" />
    </span>
    <Skeleton className={cn("h-11 w-full rounded-lg", className)} />
  </div>
);

export const SectionSkeleton = ({ title = "w-32", action, className, children }: { title?: string; action?: ReactNode; className?: string; children: ReactNode }) => (
  <Section title={<SkeletonText className={title} />} action={action} className={className}>
    {children}
  </Section>
);

export function RoomCardSkeleton({ i = 0, lines = 1, number = "text-3xl leading-none", width = "w-[2.2em]", corner = <BadgeSkeleton />, footer, children }: { i?: number; lines?: number; number?: string; width?: string; corner?: ReactNode; footer?: ReactNode; children?: ReactNode }) {
  return (
    <Card footer={footer}>
      {children}
      <span className="flex items-center justify-between gap-2">
        <span className={number}>
          <SkeletonText className={width} />
        </span>
        {corner}
      </span>
      <span className="mt-2 block">
        <SkeletonText className={longWidthAt(i)} />
      </span>
      {times(lines, (n) => (
        <span key={n} className="mt-0.5 block text-sm">
          <SkeletonText className={longWidthAt(i + n + 1)} />
        </span>
      ))}
    </Card>
  );
}

export const RoomCardsSkeleton = ({ count, className, ...card }: { count: number; className?: string } & Omit<Parameters<typeof RoomCardSkeleton>[0], "i">) => (
  <CardGrid className={className}>{times(count, (i) => <RoomCardSkeleton key={i} i={i} {...card} />)}</CardGrid>
);

export const PersonCardsSkeleton = ({ count }: { count: number }) => (
  <CardGrid>
    {times(count, (i) => (
      <Card key={i} className="py-3.5">
        <PersonRow avatar={<SkeletonAvatar />} name={<SkeletonText className={widthAt(i)} />} detail={<SkeletonText className={widthAt(i + 3)} />} />
      </Card>
    ))}
  </CardGrid>
);

const TRAILING = {
  badge: <BadgeSkeleton />,
  time: <TimeSkeleton />,
  button: <ButtonSkeleton />,
  switch: <Skeleton className="h-6 w-11 shrink-0 rounded-full" />,
} as const;

export function LinesSkeleton({ count, detail = true, avatar = false, trailing, chevron = false }: { count: number; detail?: boolean; avatar?: boolean; trailing?: keyof typeof TRAILING; chevron?: boolean }) {
  return (
    <Lines>
      {times(count, (i) => (
        <Line
          key={i}
          lead={avatar && <SkeletonAvatar />}
          title={<SkeletonText className={widthAt(i)} />}
          detail={detail && <SkeletonText className={cn("w-52", i % 2 === 1 && "w-40")} />}
          trailing={
            <>
              {trailing && TRAILING[trailing]}
              {chevron && <Skeleton className="size-4 shrink-0" />}
            </>
          }
        />
      ))}
    </Lines>
  );
}

export const RequestLinesSkeleton = ({ count }: { count: number }) => (
  <ul className="divide-y divide-border">
    {times(count, (i) => (
      <li key={i} className="flex min-h-14 items-center gap-3 py-2.5">
        <span className="w-14 shrink-0 text-xl">
          <SkeletonText className="w-11" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm">
            <SkeletonText className={widthAt(i)} />
          </span>
          <span className="block text-xs">
            <SkeletonText className={widthAt(i + 2)} />
          </span>
        </span>
        <BadgeSkeleton />
      </li>
    ))}
  </ul>
);

export const FiguresSkeleton = ({ hint = false }: { hint?: boolean }) => (
  <Figures>
    {times(4, (i) => (
      <Figure key={i} value={<SkeletonText className="w-[1.8em]" />} label={<SkeletonText className="w-20" />} hint={hint && <SkeletonText className="w-24" />} />
    ))}
  </Figures>
);

export const PeriodSkeleton = () => (
  <div className="flex h-10 min-w-0 items-center gap-3">
    <Skeleton className="size-5" />
    <span className="text-base">
      <SkeletonText className="w-36" />
    </span>
    <Skeleton className="size-5" />
  </div>
);

export const HistoryListSkeleton = () => (
  <>
    {[5, 4].map((count, i) => (
      <SectionSkeleton key={i} title={i ? "w-16" : "w-28"}>
        <LinesSkeleton count={count} chevron />
      </SectionSkeleton>
    ))}
  </>
);
