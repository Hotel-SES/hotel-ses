import { Suspense, type ReactNode } from "react";
import { MessengerShell } from "@/components/features/messages/MessagesView";
import { MessagesSkeleton } from "@/components/features/messages/MessagesSkeleton";
import { EmptyState, Panel } from "@/components/features/Panel";
import { departmentLabel } from "@/lib/format";
import { can } from "@/lib/permissions";
import { homeFor } from "@/lib/routes";
import { loadChatPeople, loadConversations, loadOpenChannels } from "@/lib/server/messages";
import { getOwnStaff, requireRoute } from "@/lib/server/session";
import { loadHotelData } from "@/utils/loadHotelData";

/**
 * Messaging (/messages and /messages/<id>). The layout holds what stays while one
 * moves between conversations: the rail and the list, loaded once and kept current
 * by the live updates. Each conversation is its own page, the only part that loads
 * again (/messages/[id]). Everything comes from the database as the signed-in person.
 */
export default function MessagesLayout({ children }: { children: ReactNode }) {
  return (
    <Suspense fallback={<MessagesSkeleton thread={false} />}>
      <Messenger>{children}</Messenger>
    </Suspense>
  );
}

async function Messenger({ children }: { children: ReactNode }) {
  const session = await requireRoute("/messages");
  const me = await getOwnStaff();
  if (!me) {
    return (
      <Panel>
        <EmptyState title="Messagerie indisponible" description="Votre compte n’a pas de fiche d’employé. Demandez au responsable informatique." />
      </Panel>
    );
  }

  const [conversations, people, { departmentsList }] = await Promise.all([loadConversations(), loadChatPeople(), loadHotelData({ departments: true })]);
  const openChannels = await loadOpenChannels(conversations.map((c) => c.id));

  return (
    <MessengerShell
      me={{ staffId: me.id, name: me.fullName, username: session.username || null }}
      conversations={conversations}
      people={people}
      openChannels={openChannels}
      departments={departmentsList.map((d) => ({ value: d.code, label: departmentLabel(d.code) }))}
      canCreateChannels={can(session.role, "channels.manage")}
      backHref={homeFor(session.role)}
    >
      {children}
    </MessengerShell>
  );
}
