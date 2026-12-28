import type { Metadata } from "next";
import { getOwnStaffId, requireSession } from "@/lib/server/session";
import { avatarSrc } from "@/lib/avatar";
import { can } from "@/lib/permissions";
import { homeFor } from "@/lib/routes";
import { loadHotel } from "@/lib/server/hotel";
import { NoticeProvider } from "@/components/app/notice";
import { SettingsView } from "@/components/features/settings/SettingsView";

export const metadata: Metadata = { title: "Paramètres" };

export default async function SettingsPage() {
  const session = await requireSession();
  const avatar = avatarSrc({ username: session.username, staffId: await getOwnStaffId() });
  const hotel = can(session.rights, "hotel.manage") ? await loadHotel() : null;
  return (
    <NoticeProvider>
      <SettingsView role={session.role} home={homeFor(session.rights)} username={session.username} displayName={session.displayName} avatar={avatar} hotel={hotel} />
    </NoticeProvider>
  );
}
