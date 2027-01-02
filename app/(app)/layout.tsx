import type { ReactNode } from "react";
import AppShell from "@/components/app/AppShell";
import { NotificationsProvider } from "@/components/app/NotificationBell";
import { NoticeProvider } from "@/components/app/notice";
import { PushAuto } from "@/components/app/PushAuto";
import { HotelListsProvider } from "@/components/app/HotelLists";
import { QuickDispatchProvider } from "@/components/app/QuickDispatch";
import { ArrivalsRefresh, RealtimeRefresh } from "@/components/app/RealtimeRefresh";
import { LiveBadgesProvider } from "@/components/app/LiveBadges";
import { getOwnStaff, requireSession } from "@/lib/server/session";
import { DelogementProvider } from "@/components/features/room/Delogement";
import { RightsProvider } from "@/components/app/RightsProvider";
import { avatarSrc } from "@/lib/avatar";
import { NOTIFICATIONS_SHOWN, type NotificationLine } from "@/lib/notifications";
import { loadLiveCounts } from "@/lib/server/badges";
import { loadBlocks, loadJobs, loadProblems, loadServices, orEmpty } from "@/lib/server/lists";
import { countWaitingArrivals } from "@/lib/server/arrivals";
import { countOpenGuestServices } from "@/lib/server/guest-services";
import { loadHotel } from "@/lib/server/hotel";
import { NO_HOTEL } from "@/lib/hotel";
import { createClient } from "@/utils/supabase/server";
import { cookies } from "next/headers";
import { can } from "@/lib/permissions";
import { countOpenByKind } from "@/lib/request-kinds";
import { countRoomsNeedingAttention } from "@/lib/tickets";
import { loadHotelData } from "@/utils/loadHotelData";
import { tourEnabled } from "@/lib/tour";
import { CallProvider } from "@/components/features/meetings/CallProvider";
import { IncomingMeeting } from "@/components/features/meetings/IncomingMeeting";
import { MiniCall } from "@/components/features/meetings/MiniCall";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children, modal }: { children: ReactNode; modal: ReactNode }) {
  const session = await requireSession();

  const [{ rooms, reclamationsList, isLiveSupabase }, me, notifications, live, problems, jobs, blocks, services, arrivals, guestServices, hotel] = await Promise.all([
    loadHotelData({ rooms: true, tickets: true }),
    getOwnStaff(),
    createClient(await cookies()).from("notifications").select("id, kind, title, body, link, created_at, read_at").order("created_at", { ascending: false }).limit(NOTIFICATIONS_SHOWN),
    loadLiveCounts(),
    orEmpty(loadProblems()),
    orEmpty(loadJobs()),
    orEmpty(loadBlocks()),
    orEmpty(loadServices()),
    can(session.rights, "guests.checkin") ? countWaitingArrivals() : null,
    can(session.rights, "services.view") ? countOpenGuestServices() : 0,
    loadHotel().catch((error) => {
      console.error(error);
      return NO_HOTEL;
    }),
  ]);
  const staffId = me?.id ?? null;
  if (notifications.error) console.error("Failed to load notifications:", notifications.error);
  const user = { name: session.displayName || session.username, avatar: avatarSrc({ username: session.username, staffId }) };
  const badges = { arrivals: arrivals ?? 0, guestServices, floorReport: ((notifications.data ?? []) as NotificationLine[]).some((n) => n.kind === "floor_report.signed" && !n.read_at) ? 1 : 0, attention: countRoomsNeedingAttention(rooms, reclamationsList), ...countOpenByKind(reclamationsList) };

  const content = (
    <NotificationsProvider staffId={staffId} notifications={(notifications.data ?? []) as NotificationLine[]}>
      <LiveBadgesProvider staffId={staffId} messages={live.messages} calendar={live.calendar}>
        <CallProvider>
          <AppShell role={session.role} chef={me?.isSupervisor === true} user={user} badges={badges} tour={tourEnabled(process.env.PRODUCT_TOUR)}>
            {children}
            {modal}
          </AppShell>
          <MiniCall />
          <IncomingMeeting />
        </CallProvider>
      </LiveBadgesProvider>
    </NotificationsProvider>
  );
  const page = can(session.rights, "rooms.stay") ? <DelogementProvider rooms={rooms}>{content}</DelogementProvider> : content;

  return (
    <RightsProvider rights={session.rights}>
      <NoticeProvider>
        <HotelListsProvider hotel={hotel} problems={problems} jobs={jobs} blocks={blocks} services={services}>
          {can(session.rights, "requests.dispatch") ? <QuickDispatchProvider rooms={rooms}>{page}</QuickDispatchProvider> : page}
        </HotelListsProvider>
        <RealtimeRefresh enabled={isLiveSupabase} />
        <ArrivalsRefresh enabled={isLiveSupabase && arrivals !== null} />
        <PushAuto />
      </NoticeProvider>
    </RightsProvider>
  );
}
