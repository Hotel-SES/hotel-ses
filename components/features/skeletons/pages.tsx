"use client";

import type { ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Box } from "@/components/features/floor-report/ReportView";
import { MessagesSkeleton, ThreadSkeleton } from "@/components/features/messages/MessagesSkeleton";
import { AgendaSkeleton, PlanningSkeleton } from "@/components/features/skeletons/calendars";
import { RequestDetailSkeleton, RoomDetailSkeleton } from "@/components/features/skeletons/details";
import {
  ButtonSkeleton,
  FieldSkeleton,
  FiguresSkeleton,
  HistoryListSkeleton,
  LinesSkeleton,
  PersonCardsSkeleton,
  RequestLinesSkeleton,
  RoomCardsSkeleton,
  SearchSkeleton,
  SectionSkeleton,
  SelectSkeleton,
  SkeletonRegion,
  SummarySkeleton,
  TimeSkeleton,
  times,
} from "@/components/features/skeletons/shapes";
import { Card, CardGrid, Lines } from "@/components/features/PageParts";
import { Kpi, KpiGrid } from "@/components/features/Kpi";
import { PageStack, Panel } from "@/components/features/Panel";
import { useRights } from "@/components/app/RightsProvider";
import { Skeleton, SkeletonAvatar, SkeletonText } from "@/components/ui/skeleton";
import { TabBarSkeleton } from "@/components/ui/tab-bar";
import { SECTIONS } from "@/lib/access";
import { can } from "@/lib/permissions";
import { ROLES } from "@/lib/roles";
import { pageOf } from "@/lib/routes";

const Toolbar = ({ tabs, picked, children }: { tabs?: number; picked?: number; children?: ReactNode }) => (
  <div className="flex flex-col gap-3">
    {children}
    {tabs && <TabBarSkeleton tabs={tabs} picked={picked} />}
    <SearchSkeleton />
  </div>
);

const TwoButtons = () => (
  <div className="flex gap-2">
    <ButtonSkeleton size="lg" className="flex-1" />
    <ButtonSkeleton size="lg" className="flex-1" />
  </div>
);

const WideAndNarrow = () => (
  <div className="flex gap-2">
    <ButtonSkeleton size="lg" className="flex-1" />
    <ButtonSkeleton size="lg" className="w-[6.6rem]" />
  </div>
);

const OneButton = () => <ButtonSkeleton size="lg" className="w-full" />;

function Dashboard() {
  return useRights().role === "reception" ? <FrontDesk /> : <Overview />;
}

const FrontDesk = () => (
  <>
    <section>
      <div className="mb-2 text-base">
        <SkeletonText className="w-14" />
      </div>
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-4">
        {times(4, (i) => (
          <div key={i} className="flex min-h-20 items-center gap-3.5 rounded-xl border border-border bg-surface p-3.5 shadow-card">
            <Skeleton className="size-12 shrink-0 rounded-xl" />
            <span className="min-w-0 flex-1">
              <span className="block text-lg">
                <SkeletonText className="w-28" />
              </span>
              <span className="block text-sm">
                <SkeletonText className="w-40" />
              </span>
            </span>
          </div>
        ))}
      </div>
    </section>
    <section>
      <div className="mb-1 text-base">
        <SkeletonText className="w-24" />
      </div>
      <RequestLinesSkeleton count={5} />
    </section>
    <KpiGrid>
      {times(4, (i) => (
        <Kpi key={i} className={i > 1 ? "max-sm:hidden" : undefined} label={<SkeletonText className="w-24" />} value={<SkeletonText className="w-10" />} hint={<SkeletonText className="w-28" />} />
      ))}
    </KpiGrid>
  </>
);

const Overview = () => (
  <>
    <SummarySkeleton className="w-64" />
    <SectionSkeleton title="w-24">
      <RoomCardsSkeleton count={3} lines={2} className="max-xl:[&>li:nth-child(n+3)]:hidden" />
    </SectionSkeleton>
    <SectionSkeleton>
      <FiguresSkeleton />
    </SectionSkeleton>
    <SectionSkeleton>
      <LinesSkeleton count={4} trailing="badge" chevron />
    </SectionSkeleton>
  </>
);

const ROOM_TABS = ["ATTENTION", "VACANT_CLEAN", "OCCUPIED", "ALL"];

function Rooms() {
  const asked = useSearchParams().get("status") ?? "ATTENTION";
  return (
    <PageStack>
      <Toolbar tabs={4} picked={ROOM_TABS.indexOf(asked)} />
      {asked === "ATTENTION" ? (
        <>
          <SectionSkeleton title="w-36">
            <RoomCardsSkeleton count={9} lines={0} />
          </SectionSkeleton>
          <SectionSkeleton title="w-28">
            <ul className="grid grid-cols-3 gap-3 sm:grid-cols-4 lg:grid-cols-6">
              {times(12, (i) => (
                <li key={i} className="rounded-xl border border-border bg-surface px-3.5 py-2.5 shadow-card">
                  <span className="block text-xl">
                    <SkeletonText className="w-12" />
                  </span>
                  <span className="block text-sm">
                    <SkeletonText className="w-14" />
                  </span>
                </li>
              ))}
            </ul>
          </SectionSkeleton>
        </>
      ) : (
        <SectionSkeleton title="w-28">
          <RoomPlan />
        </SectionSkeleton>
      )}
    </PageStack>
  );
}

const RoomPlan = () => (
  <div className="flex flex-col gap-6">
    <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs">{times(5, (i) => <SkeletonText key={i} className="w-20" />)}</div>
    {times(2, (floor) => (
      <div key={floor}>
        <div className="mb-3 text-sm">
          <SkeletonText className="w-28" />
        </div>
        <div className="grid grid-cols-[repeat(auto-fit,minmax(min(100%,28rem),1fr))] gap-3">
          {times(2, (block) => (
            <div key={block} className="min-w-0 rounded-xl border border-border bg-surface-raised p-3 md:p-4">
              <div className="mb-3 flex justify-between text-sm">
                <SkeletonText className="w-16" />
                <SkeletonText className="w-24" />
              </div>
              <div className="mb-2 text-xs">
                <SkeletonText className="w-40" />
              </div>
              <div className="grid grid-cols-[repeat(auto-fill,minmax(5.25rem,1fr))] gap-1.5">
                {times(18, (i) => (
                  <span key={i} className="flex flex-col gap-1 rounded-lg border border-border bg-surface px-2.5 py-2">
                    <span className="text-base">
                      <SkeletonText className="w-10" />
                    </span>
                    <span className="text-xs leading-snug">
                      <SkeletonText className="w-12" />
                    </span>
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    ))}
  </div>
);

const Requests = ({ picked = -1 }: { picked?: number }) => (
  <PageStack>
    <Toolbar tabs={3} picked={picked} />
    <SectionSkeleton title="w-28">
      <RoomCardsSkeleton count={6} lines={2} />
    </SectionSkeleton>
    <SectionSkeleton title="w-28">
      <RequestLinesSkeleton count={6} />
    </SectionSkeleton>
  </PageStack>
);

const Arrivals = () => (
  <>
    <SummarySkeleton
      action={
        <>
          <ButtonSkeleton className="w-[6.4rem]" />
          <ButtonSkeleton className="w-[5.9rem]" />
        </>
      }
    />
    <SearchSkeleton filter={false} />
    <SectionSkeleton title="w-24">
      <RoomCardsSkeleton count={6} number="text-2xl leading-none" width="w-[3.5em]" corner={<TimeSkeleton />} />
    </SectionSkeleton>
    <SectionSkeleton title="w-28">
      <LinesSkeleton count={4} chevron />
    </SectionSkeleton>
  </>
);

const ArrivalsQr = () => (
  <>
    <div className="flex h-10 items-center text-sm">
      <SkeletonText className="w-24" />
    </div>
    <Panel title={<SkeletonText className="w-60" />} description={<SkeletonText className="w-80" />}>
      <div className="flex flex-col items-center gap-5">
        <Skeleton className="aspect-square w-full max-w-72 rounded-xl" />
        <div className="flex flex-wrap justify-center gap-2">
          <ButtonSkeleton className="w-44" />
          <ButtonSkeleton className="w-44" />
        </div>
      </div>
    </Panel>
  </>
);

function GuestServices() {
  const rights = useRights();
  const ready = useSearchParams().get("onglet") === "prets";
  return (
    <PageStack>
      <SummarySkeleton action={can(rights, "services.create") && <ButtonSkeleton className="w-40" />} />
      <TabBarSkeleton tabs={2} picked={ready ? 1 : 0} />
      {ready ? (
        <>
          <SearchSkeleton filter={false} />
          <RoomCardsSkeleton count={6} number="text-xl leading-none" corner={null}>
            <Skeleton className="mb-3 aspect-[4/3] w-full rounded-lg" />
          </RoomCardsSkeleton>
        </>
      ) : (
        times(2, (i) => (
          <SectionSkeleton key={i} title="w-28">
            <RoomCardsSkeleton count={3} lines={3} footer={<TwoButtons />} />
          </SectionSkeleton>
        ))
      )}
    </PageStack>
  );
}

function LostItems() {
  const rights = useRights();
  const mayAdd = can(rights, "floor_reports.write");
  const returned = useSearchParams().get("onglet") === "rendus";
  return (
    <PageStack>
      <SummarySkeleton action={mayAdd && <ButtonSkeleton className="w-40" />} />
      <TabBarSkeleton tabs={2} picked={returned ? 1 : 0} />
      <SearchSkeleton filter={false} />
      <CardGrid>
        {times(6, (i) => (
          <Card key={i} footer={(mayAdd || can(rights, "lost_items.return")) && (returned ? <ButtonSkeleton className="w-44" /> : <WideAndNarrow />)}>
            <ObjectSkeleton />
            <span className="mt-2 block text-sm">
              <SkeletonText className="w-3/5" />
            </span>
          </Card>
        ))}
      </CardGrid>
    </PageStack>
  );
}

const ObjectSkeleton = () => (
  <span className="flex min-w-0 gap-3">
    <Skeleton className="size-14 shrink-0 rounded-lg" />
    <span className="min-w-0 flex-1 text-sm">
      <SkeletonText className="w-2/3" />
      <SkeletonText className="w-4/5" />
      <SkeletonText className="w-3/4" />
    </span>
  </span>
);

const FloorReport = () => (can(useRights(), "floor_reports.write") ? <ReportFormSkeleton /> : <ReportReadSkeleton />);

const ReportFormSkeleton = () => (
  <div className="flex flex-col gap-6">
    <div>
      <SummarySkeleton className="h-5 w-48" action={<ButtonSkeleton className="w-40" />} />
      <p className="text-sm">
        <SkeletonText className="w-72" />
      </p>
    </div>
    <SectionSkeleton title="w-36">
      <div className="grid gap-4 lg:grid-cols-3">
        {[5, 3, 3].map((slots, i) => (
          <div key={i} className="min-w-0">
            <p className="mb-1.5 flex justify-between text-sm">
              <SkeletonText className="w-20" />
              <SkeletonText className="w-12" />
            </p>
            <div className={slots === 5 ? "grid grid-cols-5 gap-2" : "grid grid-cols-3 gap-2"}>{times(slots, (n) => <Skeleton key={n} className="h-13 rounded-xl" />)}</div>
          </div>
        ))}
      </div>
    </SectionSkeleton>
    <div className="grid items-start gap-6 lg:grid-cols-3">
      {times(3, (i) => (
        <SectionSkeleton key={i}>
          <div className="grid min-h-12 place-items-center rounded-xl border border-border bg-surface text-sm shadow-card">
            <SkeletonText className="w-40" />
          </div>
        </SectionSkeleton>
      ))}
    </div>
    <div className="grid items-start gap-6 lg:grid-cols-3">
      {times(2, (i) => (
        <SectionSkeleton key={i}>
          {i === 0 && (
            <p className="-mt-2 mb-2 text-sm">
              <SkeletonText className="w-28" />
            </p>
          )}
          <Skeleton className="h-11 w-28 rounded-full" />
        </SectionSkeleton>
      ))}
    </div>
    <SectionSkeleton>
      <div className="grid items-end gap-4 lg:grid-cols-3">{times(3, (i) => <FieldSkeleton key={i} />)}</div>
    </SectionSkeleton>
    <SectionSkeleton>
      <ButtonSkeleton size="lg" className="w-full lg:w-48" />
    </SectionSkeleton>
    <div className="flex gap-2 border-t border-border pt-4 sm:justify-end">
      <ButtonSkeleton size="lg" className="w-32" />
      <ButtonSkeleton size="lg" className="flex-1 sm:w-48 sm:flex-none" />
    </div>
  </div>
);

const ReportReadSkeleton = () => (
  <PageStack>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <div>
        <div className="text-lg">
          <SkeletonText className="w-72" />
        </div>
        <div className="mt-0.5 text-sm">
          <SkeletonText className="w-48" />
        </div>
      </div>
      <div className="flex gap-2">
        <ButtonSkeleton className="w-40" />
        <ButtonSkeleton />
      </div>
    </div>
    <Box title={<SkeletonText className="w-32" />}>
      <div className="flex flex-col gap-2.5">
        {times(3, (i) => (
          <div key={i} className="flex items-baseline gap-4 text-xl sm:text-2xl">
            <span className="w-24 shrink-0 text-sm">
              <SkeletonText className="w-16" />
            </span>
            <SkeletonText className="w-48" />
          </div>
        ))}
      </div>
    </Box>
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
      {times(6, (i) => (
        <Box key={i} title={<SkeletonText className="w-32" />}>
          <p className="py-0.5">
            <SkeletonText className="w-44" />
          </p>
        </Box>
      ))}
    </div>
    <Box title={<SkeletonText className="w-28" />}>
      <p className="text-sm">
        <SkeletonText className="w-3/5" />
      </p>
    </Box>
  </PageStack>
);

function History() {
  const rights = useRights();
  const services = can(rights, "requests.view");
  return (
    <PageStack>
      {services && <TabBarSkeleton tabs={6} />}
      <SearchSkeleton />
      <HistoryListSkeleton />
    </PageStack>
  );
}

function WorkCards() {
  const mine = useRights().role !== "admin";
  return times(2, (i) => (
    <SectionSkeleton key={i}>
      <RoomCardsSkeleton
        count={3}
        footer={
          mine && (
            <div className="flex flex-col gap-2">
              <div className="flex gap-2">
                <ButtonSkeleton className="flex-1" />
                <ButtonSkeleton className="flex-1" />
              </div>
              <OneButton />
            </div>
          )
        }
      />
    </SectionSkeleton>
  ));
}

const ReportButton = () => can(useRights(), "requests.report") && <ButtonSkeleton className="w-[10.4rem] max-md:hidden" />;

const Work = () => (
  <PageStack>
    <SummarySkeleton className="w-52" action={<ReportButton />} />
    <WorkCards />
  </PageStack>
);

function Housekeeping() {
  const onRooms = useSearchParams().get("onglet") === "chambres";
  return (
    <PageStack>
      <SummarySkeleton className="w-52" action={<ReportButton />} />
      <TabBarSkeleton tabs={3} picked={onRooms ? 2 : 0} />
      {onRooms ? (
        <div className="flex flex-col gap-3">
          {times(8, (i) => (
            <div key={i} className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface p-3 shadow-card sm:p-4">
              <Skeleton className="m-1 size-5" />
              <span className="min-w-0 flex-1">
                <span className="flex h-6 items-center gap-2 text-base">
                  <SkeletonText className="w-28" />
                  <Skeleton className="h-6 w-20 rounded-full" />
                </span>
                <span className="mt-0.5 block text-sm">
                  <SkeletonText className="w-44" />
                </span>
              </span>
              <span className="flex w-full gap-2 sm:w-auto">
                <ButtonSkeleton className="flex-1 sm:w-40 sm:flex-none" />
                <ButtonSkeleton className="w-28" />
              </span>
            </div>
          ))}
        </div>
      ) : (
        <WorkCards />
      )}
    </PageStack>
  );
}

const TeamAccounts = () => (
  <Panel className="w-full max-w-2xl" title={<SkeletonText className="w-44" />} description={<SkeletonText className="w-96" />}>
    <ButtonSkeleton className="mb-3 w-full" />
    <ul className="flex flex-col divide-y divide-border">
      {times(6, (i) => (
        <li key={i} className="flex items-center gap-3 py-3">
          <SkeletonAvatar />
          <span className="min-w-0 flex-1">
            <span className="block text-sm">
              <SkeletonText className="w-36" />
            </span>
            <span className="block text-xs">
              <SkeletonText className="w-48" />
            </span>
          </span>
          <ButtonSkeleton className="w-10" />
        </li>
      ))}
    </ul>
  </Panel>
);

const Staff = () => (
  <>
    <Toolbar tabs={3}>
      <SummarySkeleton
        action={
          <>
            <ButtonSkeleton className="w-[6.4rem]" />
            <ButtonSkeleton className="w-[6.1rem]" />
          </>
        }
      />
    </Toolbar>
    {[4, 6, 3].map((count, i) => (
      <SectionSkeleton key={i} title="w-48">
        <PersonCardsSkeleton count={count} />
      </SectionSkeleton>
    ))}
  </>
);

const WEEK_GRID = "grid grid-cols-[minmax(0,1.9fr)_repeat(7,minmax(0,1fr))_minmax(0,1fr)_3.5rem] items-center";

const Shifts = () => (
  <>
    <Toolbar>
      <SummarySkeleton className="w-24" action={<ButtonSkeleton className="w-[6.9rem]" />} />
    </Toolbar>
    <div className="sm:hidden">
      <div className="mb-3 flex items-center gap-3">
        <SelectSkeleton className="h-11 flex-1" />
        <Skeleton className="size-11 rounded-xl" />
      </div>
      <div className="rounded-2xl bg-surface text-sm">
        {times(5, (row) => (
          <div key={row} className="border-b border-border px-4 py-3 last:border-b-0">
            <Employee />
            <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1.5">
              {times(7, (i) => (
                <span key={i} className="flex h-9 items-center gap-1.5">
                  <SkeletonText className="w-6" />
                  {i === 4 || i === 5 ? <SkeletonText className="w-9" /> : <Skeleton className="h-9 w-[5.4rem] rounded-lg" />}
                </span>
              ))}
            </div>
            <div className="mt-2 flex h-8 items-center">
              <SkeletonText className="w-24" />
            </div>
          </div>
        ))}
      </div>
    </div>
    <div className="overflow-hidden rounded-2xl border border-border bg-surface text-sm max-sm:hidden">
      <div className={`h-11 border-b border-border text-xs ${WEEK_GRID}`}>
        {times(10, (i) => (
          <span key={i} className={i ? "grid place-items-center" : "px-3"}>
            {i < 9 && <SkeletonText className={i ? "w-8" : "w-16"} />}
          </span>
        ))}
      </div>
      {times(12, (row) => (
        <div key={row} className={`min-h-[3.6rem] border-b border-border last:border-b-0 ${WEEK_GRID}`}>
          <span className="px-3">
            <Employee />
          </span>
          {times(7, (i) => (
            <span key={i} className="grid place-items-center px-1">
              <Skeleton className="h-9 w-full max-w-14 rounded-lg" />
            </span>
          ))}
          <span className="grid place-items-center">
            <SkeletonText className="w-9" />
          </span>
          <span className="grid place-items-center">
            <Skeleton className="size-4" />
          </span>
        </div>
      ))}
    </div>
  </>
);

const Employee = () => (
  <span className="flex min-w-0 items-center gap-2.5">
    <SkeletonAvatar size="sm" />
    <span className="min-w-0 flex-1">
      <SkeletonText className="w-28" />
      <span className="block text-xs">
        <SkeletonText className="w-20" />
      </span>
    </span>
  </span>
);

const ProblemBarsSkeleton = () => (
  <ul className="-mx-2 flex flex-col gap-1">
    {times(5, (i) => (
      <li key={i} className="px-2 py-1.5">
        <div className="mb-1.5 flex items-center justify-between gap-3 text-sm">
          <SkeletonText className="w-44" />
          <SkeletonText className="w-16" />
        </div>
        <Skeleton className="h-1.5 rounded-full" style={{ width: `${90 - i * 15}%` }} />
      </li>
    ))}
  </ul>
);

const ChartSkeleton = () => (
  <div className="rounded-xl border border-border bg-surface px-4 pb-3 pt-6 shadow-card">
    <div className="flex h-40 items-end gap-0.5 border-b border-border-strong pl-10">
      {times(24, (i) => (
        <Skeleton key={i} className="min-w-0 flex-1 rounded-b-none" style={{ height: `${25 + ((i * 37) % 70)}%` }} />
      ))}
    </div>
    <div className="pl-10 pt-1 text-xs">
      <SkeletonText className="w-full" />
    </div>
  </div>
);

function Analytics() {
  const tab = useSearchParams().get("tab");
  return (
    <PageStack>
      <div className="flex flex-col gap-3">
        <TabBarSkeleton tabs={3} picked={Math.max(0, ANALYTICS_TABS.indexOf(tab ?? ""))} />
        <div className="flex items-center justify-between gap-3">
          <ButtonSkeleton className="w-40" />
          <ButtonSkeleton />
        </div>
      </div>
      <div className="flex flex-col gap-6">
        <FiguresSkeleton hint />
        <div className="grid grid-cols-1 gap-x-8 gap-y-6 xl:grid-cols-2">
          <SectionSkeleton title="w-40">
            <ProblemBarsSkeleton />
          </SectionSkeleton>
          <SectionSkeleton title="w-44">{tab === "interventions" ? <ChartSkeleton /> : <LinesSkeleton count={5} trailing="time" />}</SectionSkeleton>
        </div>
        <SectionSkeleton title="w-24">
          <LinesSkeleton count={4} detail={false} chevron />
        </SectionSkeleton>
      </div>
    </PageStack>
  );
}

const ANALYTICS_TABS = ["reclamations", "interventions", "chambres"];

const Accounts = () => (
  <>
    <Toolbar tabs={3} picked={2}>
      <SummarySkeleton className="w-20" />
    </Toolbar>
    <PersonCardsSkeleton count={18} />
  </>
);

const Config = () => (
  <PageStack>
    <TabBarSkeleton tabs={can(useRights(), "rooms.inventory") ? 9 : 6} />
    <div className="grid grid-cols-1 items-start gap-x-8 gap-y-6 lg:grid-cols-2">
      {[5, 11, 5, 5].map((count, i) => (
        <SectionSkeleton key={i} title="w-48" action={<ButtonSkeleton className="w-[5.9rem]" />}>
          <LinesSkeleton count={count} detail={false} chevron />
        </SectionSkeleton>
      ))}
    </div>
  </PageStack>
);

const Access = () => (
  <>
    <div className="flex flex-col gap-3">
      <SummarySkeleton action={<ButtonSkeleton className="w-[7.2rem]" />} />
      <TabBarSkeleton tabs={ROLES.length} />
    </div>
    <div className="gap-8 lg:columns-2">
      {SECTIONS.map((section) => (
        <SectionSkeleton key={section.id} className="mb-6 break-inside-avoid">
          <Lines>
            {section.capabilities.map((capability, i) => (
              <li key={capability} className="flex min-h-14 items-center justify-between gap-3 px-1 py-1.5 text-sm">
                <SkeletonText className={i % 2 ? "w-52" : "w-40"} />
                <Skeleton className="mx-1 h-6 w-11 shrink-0 rounded-full" />
              </li>
            ))}
          </Lines>
        </SectionSkeleton>
      ))}
    </div>
  </>
);

const Activity = () => (
  <PageStack>
    <SearchSkeleton />
    {[7, 5].map((count, i) => (
      <SectionSkeleton key={i} title="w-32">
        <LinesSkeleton count={count} avatar trailing="time" />
      </SectionSkeleton>
    ))}
  </PageStack>
);

const Reviews = () => (
  <PageStack>
    <SummarySkeleton className="w-24" action={<ButtonSkeleton className="w-48" />} />
    <SectionSkeleton title="w-28">
      <RoomCardsSkeleton count={3} lines={2} />
    </SectionSkeleton>
    <SectionSkeleton title="w-28">
      <LinesSkeleton count={5} trailing="badge" chevron />
    </SectionSkeleton>
  </PageStack>
);

export const PAGE_SKELETONS: Readonly<Record<string, () => ReactNode>> = {
  "/dashboard": Dashboard,
  "/rooms": Rooms,
  "/rooms/[number]": () => <RoomDetailSkeleton frame="page" />,
  "/requests": () => <Requests />,
  "/requests/[id]": () => <RequestDetailSkeleton frame="page" />,
  "/reclamations": () => <Requests picked={0} />,
  "/interventions": () => <Requests picked={1} />,
  "/demandes": () => <Requests picked={2} />,
  "/arrivals": Arrivals,
  "/arrivals/qr": ArrivalsQr,
  "/services-clients": GuestServices,
  "/objets-trouves": LostItems,
  "/rapport-etages": FloorReport,
  "/maintenance": Work,
  "/maintenance/accounts": TeamAccounts,
  "/housekeeping": Housekeeping,
  "/service": Work,
  "/historique": History,
  "/staff": Staff,
  "/staff/shifts": Shifts,
  "/planning": PlanningSkeleton,
  "/calendar": () => <AgendaSkeleton />,
  "/marketing/calendar": () => <AgendaSkeleton editorial />,
  "/marketing/reviews": Reviews,
  "/messages": () => <MessagesSkeleton thread={false} />,
  "/messages/[id]": () => <MessagesSkeleton thread />,
  "/meetings/[id]": () => (
    <div className="flex min-h-[70dvh] flex-col">
      <ThreadSkeleton />
    </div>
  ),
  "/analytics": Analytics,
  "/admin/accounts": Accounts,
  "/admin/config": Config,
  "/admin/access": Access,
  "/admin/activity": Activity,
};

export default function PageSkeleton() {
  const pathname = usePathname();
  const Shape = PAGE_SKELETONS[pageOf(pathname, Object.keys(PAGE_SKELETONS)) ?? "/requests"];
  return (
    <SkeletonRegion className="contents">
      <Shape />
    </SkeletonRegion>
  );
}
