import "server-only";
import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { MESSAGES_PAGE, type Attachment, type ChatPerson, type ConversationSummary, type MeetingInfo, type Message, type MessageHit, type MessageRevision, type PlanInfo, type Reaction } from "@/lib/messages";

export const MESSAGES_BUCKET = "messages";

export async function loadConversations(): Promise<ConversationSummary[]> {
  const supabase = createClient(await cookies());
  const { data, error } = await supabase.rpc("my_conversations");
  if (error) throw new Error(`Could not load conversations: ${error.message}`);
  return ((data ?? []) as ConversationSummary[]).map((c) => ({ ...c, unread: Number(c.unread), member_count: Number(c.member_count) }));
}

export async function loadUnreadMessages(): Promise<number> {
  try {
    return (await loadConversations()).reduce((sum, c) => sum + (c.muted ? 0 : c.unread), 0);
  } catch (err) {
    console.error("Failed to count unread messages:", err);
    return 0;
  }
}

export async function loadMessagePage(conversationId: number, before?: Pick<Message, "created_at" | "id">) {
  const supabase = createClient(await cookies());
  let query = supabase.from("messages").select(MESSAGE_FIELDS).eq("conversation_id", conversationId);
  if (before) query = query.or(`created_at.lt."${before.created_at}",and(created_at.eq."${before.created_at}",id.lt.${before.id})`);
  const { data, error } = await query.order("created_at", { ascending: false }).order("id", { ascending: false }).limit(MESSAGES_PAGE + 1);
  if (error) throw new Error(`Could not load messages of conversation ${conversationId}: ${error.message}`);
  const rows = (data ?? []) as unknown as MessageRow[];
  return { messages: rows.slice(0, MESSAGES_PAGE).map(toMessage).reverse(), more: rows.length > MESSAGES_PAGE };
}

export async function loadMessage(conversationId: number, messageId: number): Promise<Message | null> {
  const supabase = createClient(await cookies());
  const { data, error } = await supabase.from("messages").select(MESSAGE_FIELDS).eq("conversation_id", conversationId).eq("id", messageId).maybeSingle();
  if (error) throw new Error(`Could not load message ${messageId}: ${error.message}`);
  return data ? toMessage(data as unknown as MessageRow) : null;
}

export async function loadMessagesAround(conversationId: number, messageId: number, before?: Pick<Message, "created_at" | "id">) {
  const supabase = createClient(await cookies());
  const { data: target, error } = await supabase.from("messages").select("id, created_at").eq("conversation_id", conversationId).eq("id", messageId).maybeSingle();
  if (error) throw new Error(`Could not find message ${messageId}: ${error.message}`);
  if (!target) return null;
  const at = `created_at.lt."${target.created_at}",and(created_at.eq."${target.created_at}",id.lt.${target.id})`;
  let newer = supabase.from("messages").select(MESSAGE_FIELDS).eq("conversation_id", conversationId).gte("created_at", target.created_at);
  if (before) newer = newer.or(`created_at.lt."${before.created_at}",and(created_at.eq."${before.created_at}",id.lt.${before.id})`);
  const [older, from] = await Promise.all([
    supabase.from("messages").select(MESSAGE_FIELDS).eq("conversation_id", conversationId).or(at).order("created_at", { ascending: false }).order("id", { ascending: false }).limit(AROUND + 1),
    newer.order("created_at").order("id").limit(1000),
  ]);
  if (older.error || from.error) throw new Error(`Could not load the messages around ${messageId}: ${(older.error ?? from.error)!.message}`);
  const before10 = (older.data ?? []) as unknown as MessageRow[];
  return {
    messages: [
      ...before10.slice(0, AROUND).reverse(),
      ...((from.data ?? []) as unknown as MessageRow[]).filter((m) => !(m.created_at === target.created_at && m.id < target.id)),
    ].map(toMessage),
    more: before10.length > AROUND,
  };
}
const AROUND = 10;

export async function searchMessages(query: string, conversationId?: number): Promise<MessageHit[]> {
  const supabase = createClient(await cookies());
  const { data, error } = await supabase.rpc("search_messages", { p_query: query, p_conversation: conversationId ?? null, p_limit: 40 });
  if (error) throw new Error(`Could not search messages: ${error.message}`);
  return (data ?? []) as MessageHit[];
}

export async function loadMessageHistory(messageId: number): Promise<MessageRevision[]> {
  const supabase = createClient(await cookies());
  const { data, error } = await supabase.from("message_revisions").select("id, kind, body, attachments, changed_at").eq("message_id", messageId).order("changed_at").order("id");
  if (error) throw new Error(`Could not load the history of message ${messageId}: ${error.message}`);
  return (data ?? []).map((r) => ({
    id: r.id as number,
    kind: r.kind as MessageRevision["kind"],
    body: r.body as string,
    files: ((r.attachments ?? []) as { name: string; mime_type: string; size_bytes: number }[]).map(({ name, mime_type, size_bytes }) => ({ name, mime_type, size_bytes })),
    changed_at: r.changed_at as string,
  }));
}

const MESSAGE_FIELDS =
  "id, conversation_id, sender_staff_id, sender_name, body, mentions, mentions_all, reply_to_id, created_at, edited_at, deleted_at, kind, meeting:meetings(id, started_at, ended_at, people:meeting_people(staff_id)), plan:calendar_events(id, title, note, starts_at, ends_at, recurrence, created_by_staff_id, exceptions:calendar_event_exceptions(occurrence_start), rappels:calendar_event_rappels(minutes_before)), attachments:message_attachments(id, name, mime_type, size_bytes, duration_ms, waveform), reactions:message_reactions(staff_id, emoji)";
type MessageRow = Omit<Message, "attachments" | "reactions" | "meeting" | "plan"> & {
  attachments: Attachment[] | null;
  reactions: Reaction[] | null;
  meeting: (Omit<MeetingInfo, "people"> & { people: { staff_id: number }[] }) | null;
  plan: (Omit<PlanInfo, "exceptions" | "rappels"> & { exceptions: { occurrence_start: string }[]; rappels: { minutes_before: number }[] }) | null;
};
const toMessage = ({ meeting, plan, ...m }: MessageRow): Message => ({
  ...m,
  attachments: m.attachments ?? [],
  reactions: m.reactions ?? [],
  meeting: meeting && { ...meeting, people: meeting.people.map((p) => p.staff_id) },
  plan: plan && { ...plan, exceptions: plan.exceptions.map((x) => x.occurrence_start), rappels: plan.rappels.map((r) => r.minutes_before).sort((a, b) => b - a) },
});

export async function loadThread(conversationId: number) {
  const supabase = createClient(await cookies());
  const [page, members, automatic] = await Promise.all([
    loadMessagePage(conversationId),
    supabase.from("conversation_members").select("staff_id, is_owner, last_read_at, joined_at, person:staff(id, full_name, username, department, role)").eq("conversation_id", conversationId),
    supabase.rpc("automatic_members", { p_conversation: conversationId }),
  ]);
  const failure = members.error ?? automatic.error;
  if (failure) throw new Error(`Could not load conversation ${conversationId}: ${failure.message}`);
  const stays = new Set((automatic.data ?? []) as number[]);
  if (!members.data?.length) return null;

  return {
    ...page,
    members: (members.data as unknown as { staff_id: number; is_owner: boolean; last_read_at: string; joined_at: string; person: ChatPerson | null }[])
      .filter((m) => m.person)
      .map((m) => ({ ...m.person!, is_owner: m.is_owner, last_read_at: m.last_read_at, joined_at: m.joined_at, stays: stays.has(m.staff_id) })),
  };
}

export async function loadChatPeople(): Promise<ChatPerson[]> {
  const supabase = createClient(await cookies());
  const { data, error } = await supabase.from("staff").select("id, full_name, username, department, role").not("user_id", "is", null).eq("is_active", true).order("full_name");
  if (error) throw new Error(`Could not load the directory: ${error.message}`);
  return (data ?? []) as ChatPerson[];
}
