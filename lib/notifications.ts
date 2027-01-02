import { workspaceForDepartment } from "./workspaces";

export type NotificationKind =
  | "request.assigned"
  | "request.released"
  | "request.waiting"
  | "request.resolved"
  | "request.overdue"
  | "request.reopened"
  | "room.service"
  | "room.moved"
  | "guest_service.todo"
  | "guest_service.ready"
  | "floor_report.signed"
  | "report.sent"
  | "hours.changed"
  | "account.pending"
  | "account.decided"
  | "account.created"
  | "message.new"
  | "message.mention"
  | "conversation.added"
  | "reminder.left"
  | "reminder"
  | "event.invited"
  | "event.soon"
  | "meeting.started"
  | "meeting.planned";

export interface NotificationLine {
  id: number;
  kind: string;
  title: string;
  body: string | null;
  link: string | null;
  created_at: string;
  read_at: string | null;
}

export const NOTIFICATIONS_SHOWN = 30;

export const requestLabel = (roomNumber: string | null | undefined, problem: string, source?: string | null) => `${roomNumber ? `Chambre ${roomNumber}` : source === "review" ? "Avis client" : "Requête"} · ${problem}`;

export const requestLinkForAssignee = (department: string, requestId: number) => workspaceForDepartment(department)?.path ?? `/requests/${requestId}`;

export const safeLink = (link: string | null | undefined): string | null => (typeof link === "string" && /^\/(?!\/)/.test(link) ? link : null);

export function timeAgo(then: string | number | Date, now: number): string {
  const minutes = Math.max(0, Math.round((now - new Date(then).getTime()) / 60000));
  if (minutes < 1) return "à l’instant";
  if (minutes < 60) return `il y a ${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `il y a ${hours} h`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "hier" : `il y a ${days} j`;
}
