import { notFound } from "next/navigation";
import { MessagesView } from "@/components/features/messages/MessagesView";
import { EmptyState, Panel } from "@/components/features/Panel";
import { departmentLabel } from "@/lib/format";
import { can } from "@/lib/permissions";
import { homeFor } from "@/lib/routes";
import { loadChatPeople, loadConversations, loadOpenChannels, loadThread } from "@/lib/server/messages";
import { getOwnStaff, requireRoute } from "@/lib/server/session";
import { loadHotelData } from "@/utils/loadHotelData";

/**
 * Messaging, for /messages (the list) and /messages/<id> (the list with one
 * conversation open). Everything comes from the database as the signed-in person:
 * their conversations, and of the open one only what a member may read.
 */
export async function Messaging({ conversationId }: { conversationId?: number }) {
  const session = await requireRoute("/messages");
  const me = await getOwnStaff();
  if (!me) {
    return (
      <Panel>
        <EmptyState title="Messagerie indisponible" description="Votre compte n’a pas de fiche d’employé. Demandez au responsable informatique." />
      </Panel>
    );
  }

  const [conversations, people, { departmentsList }, thread] = await Promise.all([
    loadConversations(),
    loadChatPeople(),
    loadHotelData({ departments: true }),
    conversationId === undefined ? null : loadThread(conversationId),
  ]);
  const conversation = conversationId === undefined ? undefined : conversations.find((c) => c.id === conversationId);
  // an address of a conversation I am not in (or that does not exist) is not a page
  if (conversationId !== undefined && (!conversation || !thread)) notFound();

  return (
    <MessagesView
      me={{ staffId: me.id, name: me.fullName, username: session.username || null }}
      conversations={conversations}
      thread={conversation && thread ? { conversation, ...thread } : null}
      people={people}
      openChannels={await loadOpenChannels(conversations.map((c) => c.id))}
      departments={departmentsList.map((d) => ({ value: d.code, label: departmentLabel(d.code) }))}
      canCreateChannels={can(session.role, "channels.manage")}
      backHref={homeFor(session.role)}
    />
  );
}
