import "server-only";
import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { MESSAGES_SHOWN, type Attachment, type ChatPerson, type ConversationSummary, type Message, type Reaction } from "@/lib/messages";

/** The private bucket that holds message attachments; reached only through the server. */
export const MESSAGES_BUCKET = "messages";

/** My conversations, most recent first. The database returns only those I am in. */
export async function loadConversations(): Promise<ConversationSummary[]> {
  const supabase = createClient(await cookies());
  const { data, error } = await supabase.rpc("my_conversations");
  if (error) throw new Error(`Could not load conversations: ${error.message}`);
  return ((data ?? []) as ConversationSummary[]).map((c) => ({ ...c, unread: Number(c.unread), member_count: Number(c.member_count) }));
}

/** Total of unread messages for the menu badge; a failure shows no badge rather than breaking every page. */
export async function loadUnreadMessages(): Promise<number> {
  try {
    return (await loadConversations()).reduce((sum, c) => sum + (c.muted ? 0 : c.unread), 0);
  } catch (err) {
    console.error("Failed to count unread messages:", err);
    return 0;
  }
}

/**
 * One conversation I am in: its most recent messages (oldest first) with their
 * attachments and reactions, and its members. Null when I am not in it, or it does not exist.
 */
export async function loadThread(conversationId: number) {
  const supabase = createClient(await cookies());
  const [messages, members] = await Promise.all([
    supabase
      .from("messages")
      .select("id, conversation_id, sender_staff_id, sender_name, body, reply_to_id, created_at, edited_at, deleted_at, attachments:message_attachments(id, name, mime_type, size_bytes), reactions:message_reactions(staff_id, emoji)")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: false })
      .order("id", { ascending: false })
      .limit(MESSAGES_SHOWN),
    supabase.from("conversation_members").select("staff_id, is_owner, last_read_at, joined_at, person:staff(id, full_name, username, department, role)").eq("conversation_id", conversationId),
  ]);
  const failed = messages.error ?? members.error;
  if (failed) throw new Error(`Could not load conversation ${conversationId}: ${failed.message}`);
  if (!members.data?.length) return null; // not a member: the database shows me nothing of it

  return {
    messages: ((messages.data ?? []) as unknown as (Omit<Message, "attachments" | "reactions"> & { attachments: Attachment[] | null; reactions: Reaction[] | null })[])
      .map((m) => ({ ...m, attachments: m.attachments ?? [], reactions: m.reactions ?? [] }))
      .reverse() as Message[],
    members: (members.data as unknown as { staff_id: number; is_owner: boolean; last_read_at: string; joined_at: string; person: ChatPerson | null }[])
      .filter((m) => m.person)
      .map((m) => ({ ...m.person!, is_owner: m.is_owner, last_read_at: m.last_read_at, joined_at: m.joined_at })),
  };
}

/** Everyone I can write to: the hotel's directory (people with an account), by name. */
export async function loadChatPeople(): Promise<ChatPerson[]> {
  const supabase = createClient(await cookies());
  const { data, error } = await supabase.from("staff").select("id, full_name, username, department, role").not("user_id", "is", null).order("full_name");
  if (error) throw new Error(`Could not load the directory: ${error.message}`);
  return (data ?? []) as ChatPerson[];
}

/** Public channels I have not joined yet. */
export async function loadOpenChannels(joined: readonly number[]): Promise<{ id: number; name: string }[]> {
  const supabase = createClient(await cookies());
  const { data, error } = await supabase.from("conversations").select("id, name").eq("kind", "channel").eq("is_public", true).order("name");
  if (error) throw new Error(`Could not load channels: ${error.message}`);
  return ((data ?? []) as { id: number; name: string }[]).filter((c) => !joined.includes(c.id));
}
