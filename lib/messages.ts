import { matchesWords, stripAccents } from "./search";
import { departmentLabel } from "./format";
import { isShrinkable } from "./image-shrink";
import { DAY_MS } from "./datetime";
import { expandOccurrences, type Recurrence } from "./events";

/**
 * Messaging: the shapes the screens read and the words they show. A conversation is
 * direct (two people) or a group, which may belong to a service. Nobody joins a group
 * by themselves: direction, HR and the admin manage every group, a chef de service
 * those of their service (groupRights). The admin also sees and reads the groups they
 * are not in (is_member false), without writing in them. Plain module: used by server pages, the client and tests.
 */

export type ConversationKind = "direct" | "group";

/** One of my conversations (for the admin, also every group), as the database function my_conversations() returns it. */
export interface ConversationSummary {
  id: number;
  kind: ConversationKind;
  name: string | null;
  /** A group's service: its chef manages it. Null for a direct conversation or a group of several services. */
  department: string | null;
  is_owner: boolean;
  muted: boolean;
  last_message_at: string;
  last_body: string | null;
  last_sender: string | null;
  last_deleted: boolean | null;
  /** The last message is a voice message. */
  last_voice: boolean | null;
  /** The last message is a meeting line. */
  last_meeting: boolean | null;
  unread: number;
  /** Direct conversations: the other person. */
  other_staff_id: number | null;
  other_name: string | null;
  other_username: string | null;
  member_count: number;
  /** False only for the admin, on a group they are not in: they read it, they don't write in it. */
  is_member: boolean;
  /** Kept by the database: a service's people, all staff (« Annonces »), the chefs with HR and the direction, or the three services of the rooms. Null: a group made by hand. */
  automatic: "service" | "everyone" | "chefs" | "rooms" | null;
  /** False in « Annonces », for whoever only reads it. */
  can_write: boolean;
  /** False in the automatic groups one belongs to. */
  can_leave: boolean;
}

export interface Attachment {
  id: number;
  name: string;
  mime_type: string;
  size_bytes: number;
  /** A voice message's length, as recorded. */
  duration_ms: number | null;
  /** A voice message's waveform (lib/voice.ts). */
  waveform: number[] | null;
}

/** A person's reaction to a message: one per person per message (as in WhatsApp). */
export interface Reaction {
  staff_id: number;
  emoji: string;
}

/** The meeting a meeting line stands for (supabase/migrations/20261210120000_meetings.sql). */
export interface MeetingInfo {
  id: number;
  started_at: string;
  /** Null while it is going on. */
  ended_at: string | null;
  /** Who came in (staff ids). */
  people: number[];
}

/** A planned meeting, as its line in the conversation reads it (calendar_events, layer "meeting"). */
export interface PlanInfo {
  id: number;
  title: string;
  note: string | null;
  /** The first occurrence's instants, ISO. */
  starts_at: string;
  ends_at: string;
  recurrence: Recurrence | null;
  created_by_staff_id: number | null;
  /** Occurrences cancelled one by one. */
  exceptions: string[];
  rappels: number[];
}

export interface Message {
  id: number;
  /**
   * "meeting": a line saying a meeting was started (by the sender); "plan": a meeting the
   * sender planned (its title then in body). Neither is something they wrote.
   */
  kind: "text" | "meeting" | "plan";
  meeting: MeetingInfo | null;
  /** A plan's meeting; null once cancelled. */
  plan: PlanInfo | null;
  conversation_id: number;
  sender_staff_id: number | null;
  sender_name: string;
  body: string;
  /** Members the text tags (lib/mentions.ts); `mentions_all`: « @tous ». */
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

/** Limits, the same in the form, the server action and the database. */
export const MESSAGE_MAX_LENGTH = 4000;

/** How long after sending one may still edit or delete a message (also enforced by message_guard). */
export const EDIT_WINDOW_MINUTES = 15;
export const DELETE_WINDOW_MINUTES = 60;
const within = (message: Pick<Message, "created_at" | "deleted_at">, minutes: number, now: number) =>
  message.deleted_at === null && now - Date.parse(message.created_at) <= minutes * 60_000;
export const canStillEdit = (message: Pick<Message, "created_at" | "deleted_at">, now: number) => within(message, EDIT_WINDOW_MINUTES, now);
export const canStillDelete = (message: Pick<Message, "created_at" | "deleted_at">, now: number) => within(message, DELETE_WINDOW_MINUTES, now);

/** Shortest search that asks the database (one letter would match nearly everything). */
export const SEARCH_MIN_LENGTH = 2;

/** A message found by search_messages: where, who, when, and the passage around the words. */
export interface MessageHit {
  id: number;
  conversation_id: number;
  sender_staff_id: number | null;
  sender_name: string;
  created_at: string;
  /** The passage, the words found between ⟦ and ⟧ (ts_headline). */
  snippet: string;
}

/** A found passage cut into plain text and the words found, in order. */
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

/** One earlier state of a message (message_revisions): its text before an edit, or what a deletion removed. */
export interface MessageRevision {
  id: number;
  kind: "edit" | "delete";
  body: string;
  /** The files a deletion removed, by position (opened through revisionFileLink). */
  files: { name: string; mime_type: string; size_bytes: number }[];
  changed_at: string;
}
export const ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;
/** A picture may be chosen heavier: it is shrunk before it is sent (lib/image-shrink.ts),
 *  and the server checks ATTACHMENT_MAX_BYTES on what arrives. */
export const IMAGE_PICK_MAX_BYTES = 40 * 1024 * 1024;

/** The most a chosen file may weigh, before any shrinking. */
export const pickLimit = (mimeType: string) => (isShrinkable(mimeType) ? IMAGE_PICK_MAX_BYTES : ATTACHMENT_MAX_BYTES);
export const ATTACHMENTS_PER_MESSAGE = 5;
/** Messages per page: the newest on opening, then as many older each time one scrolls up to the top. */
export const MESSAGES_PAGE = 50;

/** Whether message a comes before message b (time, then id for the same instant). */
export function isBefore(a: Pick<Message, "created_at" | "id">, b: Pick<Message, "created_at" | "id">): boolean {
  const ta = Date.parse(a.created_at);
  const tb = Date.parse(b.created_at);
  return ta < tb || (ta === tb && a.id < b.id);
}

/**
 * A reaction is one emoji, never text: a few code points (skin tones, joiners), no
 * letter, digit or space. The same rule as the database's check on message_reactions.
 */
export function isReactionEmoji(value: string): boolean {
  const codePoints = [...value].length; // as the database's char_length counts
  return codePoints >= 1 && codePoints <= 16 && !/[\p{L}\p{N}\s]/u.test(value) && /\p{Extended_Pictographic}/u.test(value);
}

/** A message's reactions as chips: one per emoji, most given first (then first given), mine marked. */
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

/** My reaction after picking `emoji`: the same one again takes it back (null). */
export const nextReaction = (current: string | null, picked: string): string | null => (current === picked ? null : picked);

/** The name a conversation goes by: the other person, or its own name. */
export function conversationTitle(c: Pick<ConversationSummary, "kind" | "name" | "other_name">): string {
  if (c.kind === "direct") return c.other_name ?? "Ancien collaborateur";
  return c.name ?? "Conversation";
}

/** What kind of conversation it is, in a few words, under its name. */
export function conversationKindLabel(
  c: Pick<ConversationSummary, "kind" | "department" | "member_count">,
  serviceName: (code: string) => string = departmentLabel
): string {
  if (c.kind === "direct") return "Message direct";
  const people = `${c.member_count} membre${c.member_count > 1 ? "s" : ""}`;
  return c.department ? `Groupe du service ${serviceName(c.department)} · ${people}` : `Groupe · ${people}`;
}

/**
 * What the signed-in person may do with groups: `all` (groups.manage: direction, HR, the
 * admin) manages every group and adds anyone; a chef de service, `department`, manages
 * the groups of that service with its people only. The database applies the same rule
 * (group_people_check).
 */
export interface GroupRights {
  all: boolean;
  department: string | null;
}

/** Whether these rights create groups at all. */
export const canCreateGroups = (rights: GroupRights) => rights.all || rights.department !== null;

/** Whether these rights manage a group of this service (null: of several services). */
export const canManageGroup = (rights: GroupRights, groupDepartment: string | null) =>
  rights.all || (groupDepartment !== null && rights.department === groupDepartment);

/**
 * Whether these rights may add this person to (or take them out of) a group of this service.
 * An automatic group already has its service's people: its chef adds guests from any other.
 */
export const canPickForGroup = (rights: GroupRights, groupDepartment: string | null, person: Pick<ChatPerson, "department">, automatic: ConversationSummary["automatic"] = null) =>
  canManageGroup(rights, groupDepartment) && (rights.all || automatic === "service" || person.department === groupDepartment);

/**
 * The services among the people a group may take, each with who is in it, by service
 * name: picking a service picks its people at that moment. A group made by hand stays a
 * list of people: only the automatic groups follow Personnel.
 */
export function servicesOf(people: readonly Pick<ChatPerson, "id" | "department">[], name: (code: string) => string): { department: string; ids: number[] }[] {
  const by = new Map<string, number[]>();
  for (const p of people) by.set(p.department, [...(by.get(p.department) ?? []), p.id]);
  return [...by].map(([department, ids]) => ({ department, ids })).sort((a, b) => name(a.department).localeCompare(name(b.department), "fr"));
}

/** Whether a service is picked: all of its people, some, or none. */
export function servicePicked(chosen: readonly number[], ids: readonly number[]): "all" | "some" | "none" {
  const n = ids.filter((id) => chosen.includes(id)).length;
  return n === 0 ? "none" : n === ids.length ? "all" : "some";
}

/** Picks a whole service (its missing people), or takes it all back out when it was all picked. */
export function toggleService(chosen: readonly number[], ids: readonly number[]): number[] {
  if (servicePicked(chosen, ids) === "all") return chosen.filter((id) => !ids.includes(id));
  return [...chosen, ...ids.filter((id) => !chosen.includes(id))];
}

/**
 * Whether a person answers what was typed in a picker: every word found in their name,
 * job or service, accents ignored (lib/search.ts). Nothing typed: everyone.
 */
export function personMatches(
  person: Pick<ChatPerson, "full_name" | "department" | "role">,
  query: string,
  serviceName: (code: string) => string,
  jobLabel: (code: string) => string
): boolean {
  return !query.trim() || matchesWords(`${person.full_name} ${jobLabel(person.role)} ${serviceName(person.department)}`, query);
}

/** The line under a conversation's name in the list: who said what last. */
export function lastMessagePreview(c: Pick<ConversationSummary, "kind" | "last_body" | "last_sender" | "last_deleted" | "last_voice"> & { last_meeting?: boolean | null }, myName: string): string {
  if (c.last_sender === null) return "Aucun message pour l’instant";
  const text = c.last_meeting ? "Réunion" : c.last_deleted ? "Message supprimé" : c.last_body || (c.last_voice ? "Message vocal" : "Pièce jointe");
  if (c.last_sender === myName) return `Vous : ${text}`;
  return c.kind === "direct" ? text : `${c.last_sender.split(" ")[0]} : ${text}`;
}

/** Total of unread messages, muted conversations left out (the badge on the menu). */
export const unreadTotal = (conversations: readonly Pick<ConversationSummary, "unread" | "muted">[]): number => conversations.reduce((sum, c) => sum + (c.muted ? 0 : Number(c.unread)), 0);

/** "1,2 Mo", "340 ko", "512 o". */
export function formatBytes(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1).replace(".", ",")} Mo`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} ko`;
  return `${bytes} o`;
}

/** A file name safe to store: no path, no odd characters, a sane length. */
export function safeFileName(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? "";
  const clean = stripAccents(base)
    .replace(/[^A-Za-z0-9._-]+/g, "-")
    .replace(/^[-.]+|-+$/g, "");
  return (clean || "fichier").slice(-120);
}

/** A voice message: what the browsers record in (VoiceRecorder). */
export const isVoice = (mimeType: string) => /^audio\/(webm|mp4|ogg)$/.test(mimeType);
export const VOICE_MAX_SECONDS = 300;
export const VOICE_MIN_MS = 700;

/** True when a file may be attached: an image, a PDF, an office or a text document, a voice message. */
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

/** An image every browser can draw, shown as a picture in the thread. HEIC/HEIF (iPhone
 *  photos) only Safari draws, so those stay a file to download. */
export const isViewableImage = (mimeType: string) => /^image\/(png|jpeg|webp|gif)$/.test(mimeType);

/** At most this many picture links asked for at once (one thread's worth). */
export const IMAGE_LINKS_MAX = 100;

/** "45 s", "12 min", "1 h 05": how long a meeting lasted. */
export function meetingDuration(startedAt: string, endedAt: string): string {
  const seconds = Math.max(0, Math.round((new Date(endedAt).getTime() - new Date(startedAt).getTime()) / 1000));
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  return `${Math.floor(minutes / 60)} h ${String(minutes % 60).padStart(2, "0")}`;
}

/**
 * A meeting's line in the thread, around its start time: `label · HH:MM · details`.
 * Nobody but the one who started it came: « manquée » for the others, « sans réponse » for them.
 */
export function meetingLine(meeting: MeetingInfo, starter: number | null, mine: boolean): { label: string; details: string; missed: boolean } {
  if (!meeting.ended_at) return { label: "Réunion en cours", details: "", missed: false };
  if (meeting.people.every((id) => id === starter)) return { label: mine ? "Réunion sans réponse" : "Réunion manquée", details: "", missed: true };
  const came = meeting.people.length;
  return { label: "Réunion", details: `${meetingDuration(meeting.started_at, meeting.ended_at)} · ${came === 1 ? "1 personne" : `${came} personnes`}`, missed: false };
}

/** The occurrence of a plan a line speaks of: the current or next one, else the last one; null when none is left at all. */
export function planOccurrence(plan: PlanInfo, now = Date.now()): { start: string; end: string; past: boolean } | null {
  const from = new Date(now).toISOString();
  const next = expandOccurrences(plan, plan.exceptions, from, new Date(now + 400 * DAY_MS).toISOString())[0];
  if (next) return { ...next, past: false };
  const last = expandOccurrences(plan, plan.exceptions, plan.starts_at, from).at(-1);
  return last ? { ...last, past: true } : null;
}
