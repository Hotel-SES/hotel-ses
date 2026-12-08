import type { ReactNode } from "react";
import { MessengerShell } from "@/components/features/messages/MessagesView";
import { EmptyState, Panel } from "@/components/features/Panel";
import { can } from "@/lib/permissions";
import { homeFor } from "@/lib/routes";
import { loadChatPeople, loadConversations } from "@/lib/server/messages";
import { getOwnStaff, requireRoute } from "@/lib/server/session";
import { loadServices } from "@/lib/server/lists";

/**
 * Messaging (/messages and /messages/<id>). The layout holds what stays while one
 * moves between conversations: the rail and the list, loaded once and kept current
 * by the live updates. Each conversation is its own page, the only part that loads
 * again (/messages/[id]). Everything comes from the database as the signed-in person.
 * While it loads, the app's loading state draws the messenger's shape ((app)/loading.tsx).
 */
export default async function MessagesLayout({ children }: { children: ReactNode }) {
  const session = await requireRoute("/messages");
  const me = await getOwnStaff();
  if (!me) {
    return (
      <Panel>
        <EmptyState title="Messagerie indisponible" description="Votre compte n’a pas de fiche d’employé. Demandez au responsable informatique." />
      </Panel>
    );
  }

  const [conversations, people, services] = await Promise.all([loadConversations(), loadChatPeople(), loadServices()]);

  return (
    <MessengerShell
      me={{ staffId: me.id, name: me.fullName, username: session.username || null }}
      conversations={conversations}
      people={people}
      departments={services.filter((s) => !s.archived_at).map((s) => ({ value: s.code, label: s.name }))}
      groupRights={{ all: can(session.rights, "groups.manage"), department: me.isSupervisor ? me.department : null }}
      backHref={homeFor(session.rights)}
    >
      {children}
    </MessengerShell>
  );
}
