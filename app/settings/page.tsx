import type { Metadata } from "next";
import { getOwnStaffId, requireSession } from "@/lib/server/session";
import { avatarSrc } from "@/lib/avatar";
import { NoticeProvider } from "@/components/app/notice";
import { SettingsView } from "@/components/features/settings/SettingsView";

export const metadata: Metadata = { title: "Paramètres · Hotel SES" };

/** Settings for whoever is signed in (any role). The proxy also guards this route. */
export default async function SettingsPage() {
  const session = await requireSession();
  const avatar = avatarSrc({ username: session.username, staffId: await getOwnStaffId() });
  return (
    <NoticeProvider>
      <SettingsView role={session.role} username={session.username} displayName={session.displayName} avatar={avatar} />
    </NoticeProvider>
  );
}
