import { matchesWords, stripAccents } from "./search";
import { departmentLabel } from "./format";
import { isShrinkable } from "./image-shrink";
import { DAY_MS } from "./datetime";
import { expandOccurrences, type Recurrence } from "./events";

export type ConversationKind = "direct" | "group";

export interface ConversationSummary {
  id: number;
  kind: ConversationKind;
  name: string | null;
  department: string | null;
  is_owner: boolean;
  muted: boolean;
  last_message_at: string;
  last_body: string | null;
  last_sender: string | null;
  last_deleted: boolean | null;
  last_voice: boolean | null;
  last_meeting: boolean | null;
  unread: number;
  other_staff_id: number | null;
  other_name: string | null;
  other_username: string | null;
  member_count: number;
  is_member: boolean;
  automatic: "service" | "everyone" | "chefs" | "rooms" | null;
  can_write: boolean;
  can_leave: boolean;
}

export interface Attachment {
  id: number;
  name: string;
  mime_type: string;
  size_bytes: number;
  duration_ms: number | null;
  waveform: number[] | null;
}

export interface Reaction {
  staff_id: number;
  emoji: string;
}

export interface MeetingInfo {
  id: number;
  started_at: string;
  ended_at: string | null;
  people: number[];
}

export interface PlanInfo {
  id: number;
  title: string;
  note: string | null;
  starts_at: string;
  ends_at: string;
  recurrence: Recurrence | null;
  created_by_staff_id: number | null;
  exceptions: string[];
  rappels: number[];
}

export interface Message {
  id: number;
  kind: "text" | "meeting" | "plan";
  meeting: MeetingInfo | null;
  plan: PlanInfo | null;
  conversation_id: number;
  sender_staff_id: number | null;
  sender_name: string;
  body: string;
  mentions: number[];
  mentions_all: boolean;
  reply_to_id: number | null;
  created_at: string;
  edited_at: string | null;
  deleted_at: string | null;
  attachments: Attachment[];
  reactions: Reaction[];
}

export interface ChatPerson {
  id: number;
  full_name: string;
  username: string | null;
  department: string;
  role: string;
}

export const MESSAGE_MAX_LENGTH = 4000;

export const EDIT_WINDOW_MINUTES = 15;
export const DELETE_WINDOW_MINUTES = 60;
const within = (message: Pick<Message, "created_at" | "deleted_at">, minutes: number, now: number) =>
  message.deleted_at === null && now - Date.parse(message.created_at) <= minutes * 60_000;
export const canStillEdit = (message: Pick<Message, "created_at" | "deleted_at">, now: number) => within(message, EDIT_WINDOW_MINUTES, now);
export const canStillDelete = (message: Pick<Message, "created_at" | "deleted_at">, now: number) => within(message, DELETE_WINDOW_MINUTES, now);

export const SEARCH_MIN_LENGTH = 2;

export interface MessageHit {
  id: number;
  conversation_id: number;
  sender_staff_id: number | null;
  sender_name: string;
  created_at: string;
  snippet: string;
}

export function snippetParts(snippet: string): { text: string; hit: boolean }[] {
  const parts: { text: string; hit: boolean }[] = [];
  for (const piece of snippet.split("⟦")) {
    const end = piece.indexOf("⟧");
    if (end < 0) {
      if (piece) parts.push({ text: piece, hit: false });
      continue;
    }
    if (end > 0) parts.push({ text: piece.slice(0, end), hit: true });
    if (piece.length > end + 1) parts.push({ text: piece.slice(end + 1), hit: false });
  }
  return parts;
}

export interface MessageRevision {
  id: number;
  kind: "edit" | "delete";
  body: string;
  files: { name: string; mime_type: string; size_bytes: number }[];
  changed_at: string;
}
export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
export const IMAGE_PICK_MAX_BYTES = 40 * 1024 * 1024;

export const pickLimit = (mimeType: string) => (isShrinkable(mimeType) ? IMAGE_PICK_MAX_BYTES : ATTACHMENT_MAX_BYTES);
export const ATTACHMENTS_PER_MESSAGE = 5;
export const MESSAGES_PAGE = 50;

export function isBefore(a: Pick<Message, "created_at" | "id">, b: Pick<Message, "created_at" | "id">): boolean {
  const ta = Date.parse(a.created_at);
  const tb = Date.parse(b.created_at);
  return ta < tb || (ta === tb && a.id < b.id);
}

export function isReactionEmoji(value: string): boolean {
  const codePoints = [...value].length;
  return codePoints >= 1 && codePoints <= 16 && !/[\p{L}\p{N}\s]/u.test(value) && /\p{Extended_Pictographic}/u.test(value);
}

export function groupReactions(reactions: readonly Reaction[], me: number): { emoji: string; count: number; mine: boolean; staffIds: number[] }[] {
  const groups = new Map<string, { emoji: string; count: number; mine: boolean; staffIds: number[] }>();
  for (const r of reactions) {
    const g = groups.get(r.emoji) ?? { emoji: r.emoji, count: 0, mine: false, staffIds: [] };
    g.count += 1;
    g.mine ||= r.staff_id === me;
    g.staffIds.push(r.staff_id);
    groups.set(r.emoji, g);
  }
  return [...groups.values()].sort((a, b) => b.count - a.count);
}

export const nextReaction = (current: string | null, picked: string): string | null => (current === picked ? null : picked);

export function conversationTitle(c: Pick<ConversationSummary, "kind" | "name" | "other_name">): string {
  if (c.kind === "direct") return c.other_name ?? "Ancien collaborateur";
  return c.name ?? "Conversation";
}

export function conversationKindLabel(
  c: Pick<ConversationSummary, "kind" | "department" | "member_count">,
  serviceName: (code: string) => string = departmentLabel
): string {
  if (c.kind === "direct") return "Message direct";
  const people = `${c.member_count} membre${c.member_count > 1 ? "s" : ""}`;
  return c.department ? `Groupe du service ${serviceName(c.department)} · ${people}` : `Groupe · ${people}`;
}

export interface GroupRights {
  all: boolean;
  department: string | null;
}

export const canCreateGroups = (rights: GroupRights) => rights.all || rights.department !== null;

export const canManageGroup = (rights: GroupRights, groupDepartment: string | null) =>
  rights.all || (groupDepartment !== null && rights.department === groupDepartment);

export const canPickForGroup = (rights: GroupRights, groupDepartment: string | null, person: Pick<ChatPerson, "department">, automatic: ConversationSummary["automatic"] = null) =>
  canManageGroup(rights, groupDepartment) && (rights.all || automatic === "service" || person.department === groupDepartment);

export function servicesOf(people: readonly Pick<ChatPerson, "id" | "department">[], name: (code: string) => string): { department: string; ids: number[] }[] {
  const by = new Map<string, number[]>();
  for (const p of people) by.set(p.department, [...(by.get(p.department) ?? []), p.id]);
  return [...by].map(([department, ids]) => ({ department, ids })).sort((a, b) => name(a.department).localeCompare(name(b.department), "fr"));
}

export function servicePicked(chosen: readonly number[], ids: readonly number[]): "all" | "some" | "none" {
  const n = ids.filter((id) => chosen.includes(id)).length;
  return n === 0 ? "none" : n === ids.length ? "all" : "some";
}

export function toggleService(chosen: readonly number[], ids: readonly number[]): number[] {
  if (servicePicked(chosen, ids) === "all") return chosen.filter((id) => !ids.includes(id));
  return [...chosen, ...ids.filter((id) => !chosen.includes(id))];
}

export function personMatches(
  person: Pick<ChatPerson, "full_name" | "department" | "role">,
  query: string,
  serviceName: (code: string) => string,
  jobLabel: (code: string) => string
): boolean {
  return !query.trim() || matchesWords(`${person.full_name} ${jobLabel(person.role)} ${serviceName(person.department)}`, query);
}

export function lastMessagePreview(c: Pick<ConversationSummary, "kind" | "last_body" | "last_sender" | "last_deleted" | "last_voice"> & { last_meeting?: boolean | null }, myName: string): string {
  if (c.last_sender === null) return "Aucun message pour l’instant";
  const text = c.last_meeting ? "Réunion" : c.last_deleted ? "Message supprimé" : c.last_body || (c.last_voice ? "Message vocal" : "Pièce jointe");
  if (c.last_sender === myName) return `Vous : ${text}`;
  return c.kind === "direct" ? text : `${c.last_sender.split(" ")[0]} : ${text}`;
}

export const unreadTotal = (conversations: readonly Pick<ConversationSummary, "unread" | "muted">[]): number => conversations.reduce((sum, c) => sum + (c.muted ? 0 : Number(c.unread)), 0);

export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} Mo`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} ko`;
  return `${bytes} o`;
}

export function safeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const clean = stripAccents(base)
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^[-.]+|-+$/g, "");
  return (clean || "fichier").slice(-120);
}

export const isVoice = (mimeType: string) => /^audio\/(webm|mp4|ogg)$/.test(mimeType);
export const VOICE_MAX_SECONDS = 300;
export const VOICE_MIN_MS = 700;

export function isAllowedAttachment(mimeType: string): boolean {
  return (
    isVoice(mimeType) ||
    /^image\/(png|jpeg|webp|gif|heic|heif)$/.test(mimeType) ||
    mimeType === "application/pdf" ||
    mimeType === "text/plain" ||
    mimeType === "text/csv" ||
    /^application\/(msword|vnd\.ms-excel|vnd\.ms-powerpoint|vnd\.openxmlformats-officedocument\.[a-z.]+)$/.test(mimeType)
  );
}

export const isImage = (mimeType: string) => mimeType.startsWith("image/");

export const isViewableImage = (mimeType: string) => /^image\/(png|jpeg|webp|gif)$/.test(mimeType);

export const IMAGE_LINKS_MAX = 100;

export function meetingDuration(startedAt: string, endedAt: string): string {
  const seconds = Math.max(0, Math.round((new Date(endedAt).getTime() - new Date(startedAt).getTime()) / 1000));
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}`;
}

export function meetingLine(meeting: MeetingInfo, starter: number | null, mine: boolean): { label: string; details: string; missed: boolean } {
  if (!meeting.ended_at) return { label: "Réunion en cours", details: "", missed: false };
  if (meeting.people.every((id) => id === starter)) return { label: mine ? "Réunion sans réponse" : "Réunion manquée", details: "", missed: true };
  const came = meeting.people.length;
  return { label: "Réunion", details: `${meetingDuration(meeting.started_at, meeting.ended_at)} · ${came === 1 ? "1 personne" : `${came} personnes`}`, missed: false };
}

export function planOccurrence(plan: PlanInfo, now = Date.now()): { start: string; end: string; past: boolean } | null {
  const from = new Date(now).toISOString();
  const next = expandOccurrences(plan, plan.exceptions, from, new Date(now + 400 * DAY_MS).toISOString())[0];
  if (next) return { ...next, past: false };
  const last = expandOccurrences(plan, plan.exceptions, plan.starts_at, from).at(-1);
  return last ? { ...last, past: true } : null;
}
