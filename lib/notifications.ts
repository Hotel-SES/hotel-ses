import { workspaceForDepartment } from "./workspaces";

/**
 * Notifications: what they are about, the words they use and where they lead.
 * Plain module: used by the server actions that send them and by the bell that
 * shows them.
 */

export type NotificationKind =
  | "request.assigned" // a request was given to you
  | "request.waiting" // a request in your service waits for someone to take it
  | "request.resolved" // a request you created is resolved
  | "request.overdue" // (heads of service, direction) a request is past its deadline (written by the database)
  | "request.reopened" // (phone alert only) that resolve was undone: replaces the « résolue » alert
  | "room.service" // (reception) a room is out of service, or back
  | "report.sent" // someone sent you the report of a period
  | "hours.changed" // your usual week, one of your days or an absence changed
  | "account.pending" // (HR) a chef added a person, to approve
  | "account.decided" // (that chef) HR approved or refused them
  | "account.created" // (IT managers) a person was added, with their account
  | "message.new" // a message in one of your conversations
  | "message.mention" // a message tags you, or everyone in the group
  | "conversation.added" // you were added to a conversation
  | "reminder.left" // a colleague left you a reminder
  | "reminder" // one of your reminders is due (written by the database)
  | "event.invited" // you were added to the people concerned by an event
  | "event.soon" // an event you are concerned by is coming (written by the database)
  | "meeting.started" // someone started a meeting in one of your conversations
  | "meeting.planned"; // a meeting planned, moved or cancelled in one of your conversations

/** A notification as the bell reads it. */
export interface NotificationLine {
  id: number;
  kind: string;
  title: string;
  body: string | null;
  link: string | null;
  created_at: string;
  read_at: string | null;
}

/** How many notifications the bell loads: the most recent ones. */
export const NOTIFICATIONS_SHOWN = 30;

/** "Chambre 1204 · Climatisation inefficace": how a request is named in a notification (`problem`: its label, lib/problems.ts). */
export const requestLabel = (roomNumber: string | null | undefined, problem: string, source?: string | null) => `${roomNumber ? `Chambre ${roomNumber}` : source === "review" ? "Avis client" : "Requête"} · ${problem}`;

/**
 * Where the person a request is given to opens it: their team's workspace when their
 * service has one (they cannot open the requests pages), else the request itself.
 */
export const requestLinkForAssignee = (department: string, requestId: number) => workspaceForDepartment(department)?.path ?? `/requests/${requestId}`;

/** A link is followed only inside the app: an absolute path, never another site. */
export const safeLink = (link: string | null | undefined): string | null => (typeof link === "string" && /^\/(?!\/)/.test(link) ? link : null);

/** "il y a 5 min", "il y a 3 h", "hier", "il y a 4 j": how long ago, from two instants. */
export function timeAgo(then: string | number | Date, now: number): string {
  const minutes = Math.max(0, Math.round((now - new Date(then).getTime()) / 60000));
  if (minutes < 1) return "à l’instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "hier" : `il y a ${days} j`;
}
