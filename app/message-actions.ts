"use server";

import { randomUUID } from "node:crypto";
import { db, failed, ok, refuse, revalidateApp } from "@/lib/server/actions-kit";
import { deny, getOwnStaff } from "@/lib/server/session";
import { isVoiceWaveform } from "@/lib/voice";
import { MESSAGES_BUCKET, loadConversations, loadMessage, loadMessageHistory, loadMessagePage, loadMessagesAround, searchMessages } from "@/lib/server/messages";
import { notify } from "@/lib/server/notify";
import { ATTACHMENTS_PER_MESSAGE, ATTACHMENT_MAX_BYTES, EDIT_WINDOW_MINUTES, IMAGE_LINKS_MAX, isVoice, MESSAGE_MAX_LENGTH, SEARCH_MIN_LENGTH, VOICE_MAX_SECONDS, isAllowedAttachment, isReactionEmoji, isViewableImage, safeFileName } from "@/lib/messages";
import { findMentions } from "@/lib/mentions";
import { createAdminClient } from "@/utils/supabase/admin";

/**
 * Messaging (capability messages.use: everyone). The database decides who is in a
 * conversation and lets only its members read and write, so each action runs as the
 * signed-in person. The secret key is used for two things a person cannot do
 * themselves: handing out upload and download links for attachments (after checking
 * membership), and alerting the other members' phones.
 *
 * Messages are not written to the activity log: who said what is in the conversation
 * itself, and its members only may read it.
 */

export interface AttachmentInput {
  path: string;
  name: string;
  mimeType: string;
  size: number;
  /** A voice message's length, as recorded. */
  durationMs?: number;
  /** A voice message's waveform (lib/voice.ts). */
  waveform?: number[];
}

async function isMember(conversationId: number): Promise<boolean> {
  const supabase = await db();
  const { data } = await supabase.rpc("is_conversation_member", { p_conversation: conversationId });
  return data === true;
}

/** Where an attachment of this conversation may be uploaded: a link valid for a short time. */
export async function prepareAttachment(conversationId: number, file: { name: string; mimeType: string; size: number }) {
  const denied = await deny("messages.use");
  if (denied) return denied;
  if (!Number.isInteger(conversationId) || !(await isMember(conversationId))) return refuse("Conversation introuvable.");
  if (!isAllowedAttachment(file.mimeType)) return refuse("Ce type de fichier n’est pas accepté : images, PDF, documents de bureau et messages vocaux seulement.");
  if (!(file.size > 0) || file.size > ATTACHMENT_MAX_BYTES) return refuse("Fichier trop volumineux : 10 Mo au plus.");

  const admin = createAdminClient();
  const { error: bucketError } = await admin.storage.createBucket(MESSAGES_BUCKET, { public: false, fileSizeLimit: ATTACHMENT_MAX_BYTES });
  if (bucketError && !/already exists/i.test(bucketError.message)) return failed("create attachments storage", bucketError);

  const name = safeFileName(file.name);
  const path = `${conversationId}/${randomUUID()}/${name}`;
  const { data, error } = await admin.storage.from(MESSAGES_BUCKET).createSignedUploadUrl(path);
  if (error || !data) return failed("prepare attachment upload", error ?? { message: "No upload link" });
  return ok({ path, token: data.token, name });
}

// a length only on a voice message, and within what the recorder allows
const durationOk = (a: AttachmentInput) =>
  (a.durationMs === undefined || (isVoice(a.mimeType) && Number.isInteger(a.durationMs) && a.durationMs >= 0 && a.durationMs <= VOICE_MAX_SECONDS * 1000 + 5000)) &&
  (a.waveform === undefined || (isVoice(a.mimeType) && isVoiceWaveform(a.waveform)));

/** The tags of a text, as asked of the database, which keeps those allowed (message_mentions_check). */
async function mentionsIn(conversationId: number, body: string): Promise<{ mentions: number[]; mentions_all: boolean }> {
  if (!body.includes("@")) return { mentions: [], mentions_all: false };
  const supabase = await db();
  const { data, error } = await supabase.from("conversation_members").select("person:staff(id, full_name)").eq("conversation_id", conversationId);
  if (error) console.error("Could not read who a message may tag:", error);
  const people = ((data ?? []) as unknown as { person: { id: number; full_name: string } | null }[]).flatMap((m) => m.person ?? []);
  const { ids, everyone } = findMentions(body, people);
  return { mentions: ids, mentions_all: everyone };
}

type Audience = { staffId: number; muted: boolean };

/**
 * Alerts the people a message tags, muted conversation or not: on their phone and under
 * the bell. The bell names the group only: its line stays after the message is changed or deleted.
 */
async function notifyMentioned(to: readonly number[], message: { id: number; conversationId: number; everyone: boolean; body: string }, sender: string, group: string) {
  const title = message.everyone ? `${sender} a mentionné tout le groupe` : `${sender} vous a mentionné`;
  await notify(
    to,
    {
      kind: "message.mention",
      title: `${title} · ${group}`,
      body: message.body.slice(0, 140),
      link: `/messages/${message.conversationId}?m=${message.id}`,
    },
    { bellText: { title, body: group } }
  );
}

/** The other members, without those who have the conversation open on screen right now (conversation_viewers). */
async function awayMembers(conversationId: number, meId: number): Promise<Audience[]> {
  const admin = createAdminClient();
  const [{ data: others }, { data: viewing, error: viewingError }] = await Promise.all([
    admin.from("conversation_members").select("staff_id, muted").eq("conversation_id", conversationId).neq("staff_id", meId),
    admin.from("conversation_viewers").select("staff_id").eq("conversation_id", conversationId).gt("until", new Date().toISOString()),
  ]);
  if (viewingError) console.error("Could not read who has the conversation open:", viewingError);
  const onScreen = new Set((viewing ?? []).map((v) => v.staff_id as number));
  return (others ?? []).map((o) => ({ staffId: o.staff_id as number, muted: o.muted as boolean })).filter((o) => !onScreen.has(o.staffId));
}

/** Sends a message, with the files uploaded for it. */
export async function sendMessage(conversationId: number, input: { body: string; replyToId?: number | null; attachments?: AttachmentInput[] }) {
  const denied = await deny("messages.use");
  if (denied) return denied;
  const body = input.body.trim();
  const attachments = input.attachments ?? [];
  if (!body && attachments.length === 0) return refuse("Écrivez un message ou joignez un fichier.");
  if (body.length > MESSAGE_MAX_LENGTH) return refuse(`Message trop long : ${MESSAGE_MAX_LENGTH} caractères au plus.`);
  if (attachments.length > ATTACHMENTS_PER_MESSAGE) return refuse(`${ATTACHMENTS_PER_MESSAGE} fichiers au plus par message.`);
  // a file belongs to this conversation's folder, and to nothing else
  if (attachments.some((a) => !a.path.startsWith(`${conversationId}/`) || a.path.includes("..") || !isAllowedAttachment(a.mimeType) || !(a.size > 0) || a.size > ATTACHMENT_MAX_BYTES || !durationOk(a)))
    return refuse("Pièce jointe non valide.");

  const me = await getOwnStaff();
  if (!me) return refuse("Votre compte n’a pas de fiche d’employé.");
  const supabase = await db();
  // the database refuses this insert unless I am a member of the conversation
  const { data: message, error } = await supabase
    .from("messages")
    .insert({ conversation_id: conversationId, body, reply_to_id: input.replyToId ?? null, ...(await mentionsIn(conversationId, body)) })
    .select("id, created_at, mentions, mentions_all")
    .single();
  if (error || !message) return failed("send message", error ?? { message: "Message not sent" });

  const admin = createAdminClient();
  if (attachments.length) {
    const { error: attachError } = await admin
      .from("message_attachments")
      .insert(attachments.map((a) => ({ message_id: message.id, conversation_id: conversationId, path: a.path, name: safeFileName(a.name), mime_type: a.mimeType, size_bytes: a.size, duration_ms: a.durationMs ?? null, waveform: a.waveform ?? null })));
    if (attachError) return failed("attach files", attachError);
  }
  await supabase.from("conversation_members").update({ last_read_at: message.created_at }).eq("conversation_id", conversationId).eq("staff_id", me.id);

  // people tagged are alerted even in a conversation they muted; the others by a phone
  // alert alone (the conversation list already counts what is unread)
  const [away, { data: conversation }] = await Promise.all([awayMembers(conversationId, me.id), admin.from("conversations").select("kind, name").eq("id", conversationId).maybeSingle()]);
  const tagged = (o: Audience) => message.mentions_all || (message.mentions as number[]).includes(o.staffId);
  const everyone = message.mentions_all === true;
  await notifyMentioned(away.filter(tagged).map((o) => o.staffId), { id: message.id, conversationId, everyone, body }, me.fullName, conversation?.name ?? "Conversation");
  await notify(
    away.filter((o) => !o.muted && !tagged(o)).map((o) => o.staffId),
    {
      kind: "message.new",
      title: conversation?.kind === "direct" ? me.fullName : `${me.fullName} · ${conversation?.name ?? "Conversation"}`,
      body: body ? body.slice(0, 140) : attachments.every((a) => isVoice(a.mimeType)) ? "Message vocal" : "Pièce jointe",
      link: `/messages/${conversationId}`,
    },
    { bell: false }
  );
  return ok({ id: message.id });
}

/** The page of messages just before one (scrolling up); the database shows only conversations I may read. */
// a time goes into a database filter as is (microseconds kept): a timestamp, nothing else
const TIMESTAMP = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d{1,6})?(Z|[+-]\d\d:\d\d)$/;

export async function loadOlderMessages(conversationId: number, before: { created_at: string; id: number }) {
  const denied = await deny("messages.use");
  if (denied) return denied;
  if (!Number.isInteger(conversationId) || !Number.isInteger(before?.id) || !TIMESTAMP.test(before?.created_at ?? "")) return refuse("Conversation introuvable.");
  try {
    return ok(await loadMessagePage(conversationId, before));
  } catch (error) {
    return failed("load older messages", error as Error);
  }
}

/** The messages I may read with these words, everywhere or in one conversation. */
export async function findMessages(query: string, conversationId?: number) {
  const denied = await deny("messages.use");
  if (denied) return denied;
  const words = typeof query === "string" ? query.trim().slice(0, 200) : "";
  if (words.length < SEARCH_MIN_LENGTH) return ok([]);
  if (conversationId !== undefined && !Number.isInteger(conversationId)) return refuse("Discussion introuvable.");
  try {
    return ok(await searchMessages(words, conversationId));
  } catch (error) {
    return failed("search messages", error as Error);
  }
}

/** A found message and what surrounds it, to show it in its conversation. */
export async function loadAroundMessage(conversationId: number, messageId: number, before?: { created_at: string; id: number }) {
  const denied = await deny("messages.use");
  if (denied) return denied;
  if (!Number.isInteger(conversationId) || !Number.isInteger(messageId)) return refuse("Message introuvable.");
  if (before && (!Number.isInteger(before.id) || !TIMESTAMP.test(before.created_at))) return refuse("Message introuvable.");
  try {
    const around = await loadMessagesAround(conversationId, messageId, before);
    return around ? ok(around) : refuse("Ce message n’existe plus.");
  } catch (error) {
    return failed("load messages around", error as Error);
  }
}

/** One message as it is now, when a live event names it. */
export async function loadOneMessage(conversationId: number, messageId: number) {
  const denied = await deny("messages.use");
  if (denied) return denied;
  if (!Number.isInteger(conversationId) || !Number.isInteger(messageId)) return refuse("Message introuvable.");
  try {
    return ok(await loadMessage(conversationId, messageId));
  } catch (error) {
    return failed("load a message", error as Error);
  }
}

/** My conversation list as it is now, when my inbox says it changed. */
export async function myConversations() {
  const denied = await deny("messages.use");
  if (denied) return denied;
  try {
    return ok(await loadConversations());
  } catch (error) {
    return failed("load conversations", error as Error);
  }
}

/** Changes the text of my own message. */
export async function editMessage(messageId: number, body: string) {
  const denied = await deny("messages.use");
  if (denied) return denied;
  const text = body.trim();
  if (!text) return refuse("Le message est vide.");
  if (text.length > MESSAGE_MAX_LENGTH) return refuse(`Message trop long : ${MESSAGE_MAX_LENGTH} caractères au plus.`);
  const supabase = await db();
  const { data: before } = await supabase.from("messages").select("conversation_id, mentions, mentions_all, conversation:conversations(name)").eq("id", messageId).maybeSingle();
  if (!before) return refuse("Ce message ne peut pas être modifié.");
  const { data, error } = await supabase.from("messages").update({ body: text, ...(await mentionsIn(before.conversation_id, text)) }).eq("id", messageId).is("deleted_at", null).select("id, mentions, mentions_all");
  if (error?.message === "message_edit_window") return refuse(`Un message ne se modifie que dans les ${EDIT_WINDOW_MINUTES} minutes après son envoi.`);
  if (error) return failed("edit message", error);
  if (!data.length) return refuse("Ce message ne peut pas être modifié.");

  // someone the change tags for the first time is alerted; nobody is told twice
  const [after] = data;
  const added = (after.mentions as number[]).filter((id) => !(before.mentions as number[]).includes(id));
  const me = await getOwnStaff();
  if (me && !before.mentions_all && (after.mentions_all || added.length)) {
    const told = (id: number) => (after.mentions_all ? !(before.mentions as number[]).includes(id) : added.includes(id));
    const to = (await awayMembers(before.conversation_id, me.id)).map((o) => o.staffId).filter(told);
    const group = (before.conversation as unknown as { name: string | null } | null)?.name ?? "Conversation";
    await notifyMentioned(to, { id: messageId, conversationId: before.conversation_id, everyone: after.mentions_all === true, body: text }, me.fullName, group);
  }
  return ok();
}

/**
 * My reaction to a message: an emoji sets it (replacing the one I had), null takes it
 * back. The database checks I am in the conversation and the message is not deleted.
 */
export async function reactToMessage(messageId: number, emoji: string | null) {
  const denied = await deny("messages.use");
  if (denied) return denied;
  if (!Number.isInteger(messageId) || messageId <= 0) return refuse("Message introuvable.");
  if (emoji !== null && !isReactionEmoji(emoji)) return refuse("Une réaction est un seul émoji.");
  const supabase = await db();
  const { error } = await supabase.rpc("set_message_reaction", { p_message: messageId, p_emoji: emoji });
  if (error?.code === "42501") return refuse("Impossible de réagir à ce message.");
  if (error) return failed("react to message", error);
  return ok();
}

/**
 * Removes my own message for the conversation (« Message supprimé »). The database keeps
 * its text and files in the message's history (message_guard, message_revisions).
 */
export async function deleteMessage(messageId: number) {
  const denied = await deny("messages.use");
  if (denied) return denied;
  const supabase = await db();
  const { data, error } = await supabase.from("messages").update({ deleted_at: new Date().toISOString() }).eq("id", messageId).is("deleted_at", null).select("id");
  if (error?.message === "message_delete_window") return refuse(`Un message ne se supprime que dans l’heure qui suit son envoi.`);
  if (error) return failed("delete message", error);
  if (!data.length) return refuse("Ce message ne peut pas être supprimé.");
  return ok();
}

/** What an edited or deleted message said before (messages.history, in a conversation I may read). */
export async function messageHistory(messageId: number) {
  const denied = await deny("messages.history");
  if (denied) return denied;
  if (!Number.isInteger(messageId) || messageId <= 0) return refuse("Message introuvable.");
  try {
    return ok(await loadMessageHistory(messageId));
  } catch (error) {
    return failed("load message history", error as Error);
  }
}

/** A short-lived link to a file a deletion removed, read through the history's own rules. */
export async function revisionFileLink(revisionId: number, index: number) {
  const denied = await deny("messages.history");
  if (denied) return denied;
  if (!Number.isInteger(revisionId) || !Number.isInteger(index) || index < 0) return refuse("Fichier introuvable.");
  const supabase = await db();
  const { data, error } = await supabase.from("message_revisions").select("attachments").eq("id", revisionId).maybeSingle();
  if (error) return failed("read message revision", error);
  const file = ((data?.attachments ?? []) as { path: string; name: string }[])[index];
  if (!file) return refuse("Fichier introuvable.");
  const { data: link, error: linkError } = await createAdminClient().storage.from(MESSAGES_BUCKET).createSignedUrl(file.path, 300, { download: file.name });
  if (linkError) return failed("sign revision file", linkError);
  return ok({ url: link.signedUrl });
}

/** Marks a conversation read up to now. */
export async function markConversationRead(conversationId: number) {
  const denied = await deny("messages.use");
  if (denied) return denied;
  const me = await getOwnStaff();
  if (!me) return ok();
  const supabase = await db();
  const { error } = await supabase.from("conversation_members").update({ last_read_at: new Date().toISOString() }).eq("conversation_id", conversationId).eq("staff_id", me.id);
  if (error) return failed("mark conversation read", error);
  // what tagged me here has been seen
  const { error: bellError } = await supabase.from("notifications").update({ read_at: new Date().toISOString() }).eq("kind", "message.mention").like("link", `/messages/${Number(conversationId)}?m=%`).is("read_at", null);
  if (bellError) console.error("Could not mark the mentions read:", bellError);
  return ok();
}

/** Mutes or unmutes a conversation for me: no phone alert, no count on the menu. */
export async function setConversationMuted(conversationId: number, muted: boolean) {
  const denied = await deny("messages.use");
  if (denied) return denied;
  const me = await getOwnStaff();
  if (!me) return refuse("Votre compte n’a pas de fiche d’employé.");
  const supabase = await db();
  const { error } = await supabase.from("conversation_members").update({ muted }).eq("conversation_id", conversationId).eq("staff_id", me.id);
  if (error) return failed("mute conversation", error);
  revalidateApp();
  return ok();
}

/** A link to play a voice message in the page, valid an hour. Only for those who may read its conversation. */
export async function voiceLink(attachmentId: number) {
  const denied = await deny("messages.use");
  if (denied) return denied;
  if (!Number.isInteger(attachmentId)) return refuse("Message vocal introuvable.");
  const supabase = await db();
  // the database returns the row only to someone who may read the conversation
  const { data: attachment } = await supabase.from("message_attachments").select("path, mime_type").eq("id", attachmentId).maybeSingle();
  if (!attachment || !isVoice(attachment.mime_type as string)) return refuse("Message vocal introuvable.");
  const { data, error } = await createAdminClient().storage.from(MESSAGES_BUCKET).createSignedUrl(attachment.path as string, 3600);
  if (error || !data) return failed("open voice message", error ?? { message: "No link" });
  return ok({ url: data.signedUrl });
}

/** A link to open an attachment, valid five minutes. Only for a member of its conversation. */
export async function attachmentLink(attachmentId: number) {
  const denied = await deny("messages.use");
  if (denied) return denied;
  const supabase = await db();
  // the database returns the row only to a member of the conversation
  const { data: attachment } = await supabase.from("message_attachments").select("path, name").eq("id", attachmentId).maybeSingle();
  if (!attachment) return refuse("Fichier introuvable.");
  const { data, error } = await createAdminClient().storage.from(MESSAGES_BUCKET).createSignedUrl(attachment.path, 300, { download: attachment.name });
  if (error || !data) return failed("open attachment", error ?? { message: "No link" });
  return ok({ url: data.signedUrl });
}

/**
 * Links to show pictures in the thread, valid an hour: id → url. Only the images of
 * the given ones that the database lets me read (a member of their conversation).
 * Shown, not downloaded: no download name on the link.
 */
export async function imageLinks(attachmentIds: number[]) {
  const denied = await deny("messages.use");
  if (denied) return denied;
  const ids = [...new Set(attachmentIds)].filter((id) => Number.isInteger(id) && id > 0).slice(0, IMAGE_LINKS_MAX);
  if (!ids.length) return ok({ urls: {} as Record<number, string> });
  const supabase = await db();
  const { data: rows, error } = await supabase.from("message_attachments").select("id, path, mime_type").in("id", ids);
  if (error) return failed("read image attachments", error);
  const images = (rows ?? []).filter((r) => isViewableImage(r.mime_type as string));
  if (!images.length) return ok({ urls: {} as Record<number, string> });
  const { data: links, error: linkError } = await createAdminClient().storage.from(MESSAGES_BUCKET).createSignedUrls(images.map((r) => r.path as string), 3600);
  if (linkError || !links) return failed("sign image attachments", linkError ?? { message: "No links" });
  const byPath = new Map(links.flatMap((l) => (l.signedUrl && l.path ? [[l.path, l.signedUrl] as const] : [])));
  const urls: Record<number, string> = {};
  for (const r of images) {
    const url = byPath.get(r.path as string);
    if (url) urls[r.id as number] = url;
  }
  return ok({ urls });
}

/* ───────────── conversations ───────────── */

/** The direct conversation with someone: the existing one, or a new one. */
export async function openDirectConversation(staffId: number) {
  const denied = await deny("messages.use");
  if (denied) return denied;
  const supabase = await db();
  const { data, error } = await supabase.rpc("open_direct_conversation", { p_other: staffId });
  if (error || typeof data !== "number") return failed("open direct conversation", error ?? { message: "No conversation" });
  revalidateApp();
  return ok({ id: data });
}

/**
 * A group with the people chosen, of a service or of several (null); they are told.
 * Direction, HR and the admin create any group; a chef de service, groups of their own
 * service with its people only (the database checks it: group_people_check).
 */
export async function createGroup(name: string, memberIds: number[], department: string | null) {
  const denied = await deny("messages.use");
  if (denied) return denied;
  const title = name.trim();
  if (!title || title.length > 80) return refuse("Donnez un nom au groupe (80 caractères au plus).");
  const members = cleanIds(memberIds);
  if (members.length === 0) return refuse("Choisissez au moins une personne.");
  const supabase = await db();
  const { data, error } = await supabase.rpc("create_group_conversation", { p_name: title, p_members: members, p_department: department || null });
  if (error || typeof data !== "number") return failed("create group", error ?? { message: "No conversation" });
  await notify(members, { kind: "conversation.added", title: "Vous avez été ajouté à un groupe", body: title, link: `/messages/${data}` });
  revalidateApp();
  return ok({ id: data });
}

/** People added to a group by whoever manages it; they are told. */
export async function addGroupMembers(conversationId: number, memberIds: number[]) {
  const denied = await deny("messages.use");
  if (denied) return denied;
  const members = cleanIds(memberIds);
  if (!Number.isInteger(conversationId) || members.length === 0) return refuse("Choisissez au moins une personne.");
  const supabase = await db();
  const { error } = await supabase.rpc("add_conversation_members", { p_conversation: conversationId, p_members: members });
  if (error) return failed("add group members", error);
  const { data: group } = await supabase.from("conversations").select("name").eq("id", conversationId).maybeSingle();
  await notify(members, { kind: "conversation.added", title: "Vous avez été ajouté à un groupe", body: group?.name ?? "", link: `/messages/${conversationId}` });
  revalidateApp();
  return ok();
}

/** Someone taken out of a group by whoever manages it. */
/** Renames a group (whoever manages it; the database checks and writes the journal line). */
export async function renameGroup(conversationId: number, name: string) {
  const denied = await deny("messages.use");
  if (denied) return denied;
  const title = typeof name === "string" ? name.trim() : "";
  if (!Number.isInteger(conversationId)) return refuse("Groupe introuvable.");
  if (!title || title.length > 80) return refuse("Donnez un nom au groupe (80 caractères au plus).");
  const supabase = await db();
  const { error } = await supabase.rpc("rename_group", { p_conversation: conversationId, p_name: title });
  if (error) return failed("rename group", error);
  revalidateApp();
  return ok();
}

export async function removeGroupMember(conversationId: number, staffId: number) {
  const denied = await deny("messages.use");
  if (denied) return denied;
  if (!Number.isInteger(conversationId) || !Number.isInteger(staffId)) return refuse("Personne introuvable.");
  const supabase = await db();
  const { error } = await supabase.rpc("remove_conversation_member", { p_conversation: conversationId, p_staff: staffId });
  if (error) return failed("remove group member", error);
  revalidateApp();
  return ok();
}

const cleanIds = (ids: number[]) => [...new Set(ids)].filter((id) => Number.isInteger(id));

export async function leaveConversation(conversationId: number) {
  const denied = await deny("messages.use");
  if (denied) return denied;
  const supabase = await db();
  const { error } = await supabase.rpc("leave_conversation", { p_conversation: conversationId });
  if (error) return failed("leave conversation", error);
  revalidateApp();
  return ok();
}
