"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowLeft, BellOff, BellRing, CornerUpLeft, FileText, Hash, ImageIcon, LogOut, MessageSquarePlus, MessagesSquare, Paperclip, Pencil, Search, Send, Trash2, UsersRound, X } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/features/Panel";
import { useActions } from "@/hooks/useActions";
import { avatarSrc } from "@/lib/avatar";
import { formatDate, formatTime } from "@/lib/datetime";
import {
  ATTACHMENTS_PER_MESSAGE,
  ATTACHMENT_MAX_BYTES,
  MESSAGE_MAX_LENGTH,
  conversationKindLabel,
  conversationTitle,
  formatBytes,
  isAllowedAttachment,
  isImage,
  lastMessagePreview,
  type Attachment,
  type ChatPerson,
  type ConversationSummary,
  type Message,
} from "@/lib/messages";
import { cn } from "@/lib/utils";
import { createClient } from "@/utils/supabase/client";
import { attachmentLink, deleteMessage, editMessage, leaveConversation, markConversationRead, prepareAttachment, sendMessage, setConversationMuted, type AttachmentInput } from "@/app/message-actions";
import { NewConversationSheet } from "./NewConversationSheet";

export interface Thread {
  conversation: ConversationSummary;
  messages: Message[];
  members: (ChatPerson & { is_owner: boolean })[];
}

/** Space under the thread: the top bar, the page's padding and, on a phone, the tab bar. */
const PANE_HEIGHT = "h-[calc(100dvh-10.5rem-var(--safe-bottom)-var(--safe-top))] md:h-[calc(100dvh-8rem)]";

/**
 * Messaging, laid out like a messenger: the conversations on the left, the open one
 * on the right; on a phone, one or the other. Messages arrive live: the database
 * sends each person only the messages of their own conversations.
 */
export function MessagesView({
  me,
  conversations,
  thread,
  people,
  openChannels,
  departments,
  canCreateChannels,
}: {
  me: { staffId: number; name: string };
  conversations: ConversationSummary[];
  thread: Thread | null;
  people: ChatPerson[];
  openChannels: { id: number; name: string }[];
  departments: { value: string; label: string }[];
  canCreateChannels: boolean;
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [creating, setCreating] = useState(false);
  const activeId = thread?.conversation.id ?? null;

  // Live: any new or changed message of mine refreshes what is on screen.
  useEffect(() => {
    const supabase = createClient();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 150);
    };
    const channel = supabase
      .channel(`messages-${me.staffId}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "messages" }, refresh)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "conversation_members", filter: `staff_id=eq.${me.staffId}` }, refresh)
      .subscribe();
    return () => {
      clearTimeout(timer);
      supabase.removeChannel(channel);
    };
  }, [me.staffId, router]);

  const shown = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("fr");
    return q ? conversations.filter((c) => conversationTitle(c).toLocaleLowerCase("fr").includes(q)) : conversations;
  }, [conversations, search]);

  return (
    <div className={cn("grid min-h-0 overflow-hidden rounded-xl border border-border bg-surface shadow-card md:grid-cols-[20rem_minmax(0,1fr)]", PANE_HEIGHT)}>
      {/* the list: hidden on a phone while a conversation is open */}
      <aside className={cn("flex min-h-0 flex-col border-border md:border-r", activeId !== null && "hidden md:flex")} aria-label="Conversations">
        <div className="flex items-center gap-2 border-b border-border p-3">
          <label className="relative min-w-0 flex-1">
            <span className="sr-only">Rechercher une conversation</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-muted" aria-hidden />
            <input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Rechercher"
              className="focus-ring h-10 w-full rounded-lg border border-border bg-surface-raised pl-9 pr-3 text-base text-fg placeholder:text-fg-muted md:text-sm"
            />
          </label>
          <Button variant="primary" size="touch" onClick={() => setCreating(true)} aria-label="Nouvelle conversation" title="Nouvelle conversation" className="px-3">
            <MessageSquarePlus className="size-4" aria-hidden />
          </Button>
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto p-1.5">
          {shown.length === 0 && (
            <li>
              <EmptyState icon={<MessagesSquare />} title={search ? "Aucune conversation trouvée" : "Aucune conversation"} description={search ? undefined : "Écrivez à un collègue ou créez un groupe avec le bouton ci-dessus."} />
            </li>
          )}
          {shown.map((c) => (
            <li key={c.id}>
              <Link
                href={`/messages/${c.id}`}
                aria-current={c.id === activeId ? "page" : undefined}
                className={cn("focus-ring flex items-center gap-3 rounded-lg px-2.5 py-2.5 transition-colors", c.id === activeId ? "bg-surface-hover" : "hover:bg-surface-hover")}
              >
                <ConversationAvatar conversation={c} />
                <span className="min-w-0 flex-1">
                  <span className="flex items-baseline gap-2">
                    <span className={cn("min-w-0 flex-1 truncate text-sm text-fg", c.unread > 0 ? "font-semibold" : "font-medium")}>{conversationTitle(c)}</span>
                    <span className="shrink-0 text-[11px] tabular-nums text-fg-muted">{shortWhen(c.last_message_at)}</span>
                  </span>
                  <span className="flex items-center gap-2">
                    <span className={cn("min-w-0 flex-1 truncate text-xs", c.unread > 0 ? "text-fg-secondary" : "text-fg-muted")}>{lastMessagePreview(c, me.name)}</span>
                    {c.muted && <BellOff className="size-3 shrink-0 text-fg-subtle" aria-label="En sourdine" />}
                    {c.unread > 0 && (
                      <span className={cn("grid min-w-5 shrink-0 place-items-center rounded-full px-1 text-[11px] font-semibold leading-5 tabular-nums", c.muted ? "bg-surface-hover text-fg-muted" : "bg-brand text-brand-foreground")}>
                        {c.unread > 99 ? "99+" : c.unread}
                        <span className="sr-only"> non lus</span>
                      </span>
                    )}
                  </span>
                </span>
              </Link>
            </li>
          ))}
        </ul>
      </aside>

      {/* the open conversation */}
      <section className={cn("min-h-0 flex-col", activeId === null ? "hidden md:flex" : "flex")} aria-label={thread ? conversationTitle(thread.conversation) : "Conversation"}>
        {thread ? (
          <ThreadPane key={thread.conversation.id} me={me} thread={thread} />
        ) : (
          <div className="grid flex-1 place-items-center p-6">
            <EmptyState icon={<MessagesSquare />} title="Choisissez une conversation" description="Ou commencez-en une nouvelle : un message direct, un groupe privé ou un canal." />
          </div>
        )}
      </section>

      <NewConversationSheet
        open={creating}
        onOpenChange={setCreating}
        meId={me.staffId}
        people={people}
        openChannels={openChannels}
        departments={departments}
        canCreateChannels={canCreateChannels}
        onOpened={(conversationId) => {
          setCreating(false);
          router.push(`/messages/${conversationId}`);
        }}
      />
    </div>
  );
}

/** "14:05" today, "hier", else "28/11". */
function shortWhen(instant: string): string {
  const day = formatDate(instant);
  if (day === formatDate(Date.now())) return formatTime(instant);
  if (day === formatDate(Date.now() - 864e5)) return "hier";
  return day.slice(0, 5);
}

function ConversationAvatar({ conversation }: { conversation: ConversationSummary }) {
  if (conversation.kind === "direct") return <Avatar src={avatarSrc({ username: conversation.other_username, staffId: conversation.other_staff_id })} name={conversationTitle(conversation)} size="md" />;
  return (
    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-surface-hover text-fg-muted [&>svg]:size-5" aria-hidden>
      {conversation.kind === "channel" ? <Hash /> : <UsersRound />}
    </span>
  );
}

/* ───────────── the open conversation ───────────── */

function ThreadPane({ me, thread }: { me: { staffId: number; name: string }; thread: Thread }) {
  const router = useRouter();
  const { run, flash, isPending } = useActions();
  const { conversation, messages, members } = thread;
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editing, setEditing] = useState<Message | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  const byId = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages]);
  const usernames = useMemo(() => new Map(members.map((m) => [m.id, m.username])), [members]);
  const lastId = messages.at(-1)?.id ?? 0;
  const canLeave = conversation.kind === "group" || (conversation.kind === "channel" && conversation.is_public);

  // Newest message in view, and the conversation marked read, each time one arrives.
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
    if (conversation.unread > 0 || lastId) void markConversationRead(conversation.id).then(() => conversation.unread > 0 && router.refresh());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastId, conversation.id]);

  const pick = (list: FileList | null) => {
    const picked = [...(list ?? [])];
    const refused = picked.find((f) => !isAllowedAttachment(f.type) || f.size > ATTACHMENT_MAX_BYTES);
    if (refused) flash("danger", f(refused));
    setFiles((prev) => [...prev, ...picked.filter((f) => isAllowedAttachment(f.type) && f.size <= ATTACHMENT_MAX_BYTES)].slice(0, ATTACHMENTS_PER_MESSAGE));
    if (fileInput.current) fileInput.current.value = "";
  };
  const f = (file: File) => (file.size > ATTACHMENT_MAX_BYTES ? `${file.name} dépasse 10 Mo.` : `${file.name} : ce type de fichier n’est pas accepté.`);

  const submit = async () => {
    const body = text.trim();
    if (sending || (!body && files.length === 0)) return;
    setSending(true);
    try {
      if (editing) {
        const res = await editMessage(editing.id, body);
        if (!res.success) return flash("danger", res.error || "Impossible de modifier le message.");
      } else {
        // each file goes straight to storage with a short-lived link, then the message names them
        const attachments: AttachmentInput[] = [];
        const supabase = createClient();
        for (const file of files) {
          const ticket = await prepareAttachment(conversation.id, { name: file.name, mimeType: file.type, size: file.size });
          if (!ticket.success) return flash("danger", ticket.error || `Impossible d’envoyer ${file.name}.`);
          const { error } = await supabase.storage.from("messages").uploadToSignedUrl(ticket.data.path, ticket.data.token, file, { contentType: file.type });
          if (error) return flash("danger", `Impossible d’envoyer ${file.name}.`);
          attachments.push({ path: ticket.data.path, name: ticket.data.name, mimeType: file.type, size: file.size });
        }
        const res = await sendMessage(conversation.id, { body, replyToId: replyTo?.id ?? null, attachments });
        if (!res.success) return flash("danger", res.error || "Impossible d’envoyer le message.");
      }
      setText("");
      setFiles([]);
      setReplyTo(null);
      setEditing(null);
      router.refresh();
      input.current?.focus();
    } finally {
      setSending(false);
    }
  };

  const open = (attachment: Attachment) =>
    run(async () => {
      const res = await attachmentLink(attachment.id);
      if (res.success) window.open(res.data.url, "_blank", "noopener");
      else flash("danger", res.error || "Impossible d’ouvrir le fichier.");
    });

  const remove = (message: Message) =>
    run(async () => {
      const res = await deleteMessage(message.id);
      if (res.success) router.refresh();
      else flash("danger", res.error || "Impossible de supprimer le message.");
    });

  let previousDay = "";
  return (
    <>
      <header className="flex items-center gap-2 border-b border-border px-2 py-2 md:px-4">
        <Link href="/messages" aria-label="Retour aux conversations" className="focus-ring grid size-10 shrink-0 place-items-center rounded-lg text-fg-muted hover:bg-surface-hover hover:text-fg md:hidden">
          <ArrowLeft className="size-5" aria-hidden />
        </Link>
        <ConversationAvatar conversation={conversation} />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-sm font-semibold text-fg">{conversationTitle(conversation)}</h2>
          <p className="truncate text-xs text-fg-muted">{conversationKindLabel(conversation)}</p>
        </div>
        <Button
          variant="ghost"
          size="touch"
          className="px-2.5"
          disabled={isPending}
          aria-label={conversation.muted ? "Réactiver les alertes de cette conversation" : "Mettre cette conversation en sourdine"}
          title={conversation.muted ? "Réactiver les alertes" : "Mettre en sourdine"}
          onClick={() =>
            run(async () => {
              const res = await setConversationMuted(conversation.id, !conversation.muted);
              if (res.success) router.refresh();
              else flash("danger", res.error || "Impossible de changer le réglage.");
            })
          }
        >
          {conversation.muted ? <BellOff className="size-4" aria-hidden /> : <BellRing className="size-4" aria-hidden />}
        </Button>
        {canLeave && (
          <Button
            variant="ghost"
            size="touch"
            className="px-2.5"
            disabled={isPending}
            aria-label="Quitter la conversation"
            title="Quitter la conversation"
            onClick={() =>
              run(async () => {
                const res = await leaveConversation(conversation.id);
                if (res.success) router.push("/messages");
                else flash("danger", res.error || "Impossible de quitter la conversation.");
              })
            }
          >
            <LogOut className="size-4" aria-hidden />
          </Button>
        )}
      </header>

      <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3 md:px-5" role="log" aria-live="polite">
        {messages.length === 0 && <p className="py-10 text-center text-sm text-fg-muted">Aucun message pour l’instant. Écrivez le premier.</p>}
        {messages.map((message, i) => {
          const day = formatDate(message.created_at);
          const newDay = day !== previousDay;
          previousDay = day;
          const mine = message.sender_staff_id === me.staffId;
          const prev = messages[i - 1];
          const sameSender = !newDay && prev && prev.sender_staff_id === message.sender_staff_id;
          const quoted = message.reply_to_id ? byId.get(message.reply_to_id) : undefined;
          return (
            <div key={message.id}>
              {newDay && (
                <p className="my-3 text-center text-[11px] font-medium text-fg-muted">
                  <span className="rounded-full bg-surface-hover px-2.5 py-1">{day === formatDate(Date.now()) ? "Aujourd’hui" : day}</span>
                </p>
              )}
              <div className={cn("group flex items-end gap-2", mine ? "flex-row-reverse" : "flex-row", sameSender ? "mt-1" : "mt-3")}>
                {!mine && conversation.kind !== "direct" && (
                  <span className="w-8 shrink-0">{!sameSender && <Avatar src={avatarSrc({ username: message.sender_staff_id ? usernames.get(message.sender_staff_id) : null, staffId: message.sender_staff_id })} name={message.sender_name} />}</span>
                )}
                <div className={cn("max-w-[82%] rounded-2xl px-3 py-2 text-sm md:max-w-[70%]", mine ? "bg-brand text-brand-foreground" : "bg-surface-hover text-fg", message.deleted_at && "italic opacity-70")}>
                  {!mine && !sameSender && conversation.kind !== "direct" && <p className="mb-0.5 text-xs font-semibold text-fg-secondary">{message.sender_name}</p>}
                  {quoted && !message.deleted_at && (
                    <p className={cn("mb-1 border-l-2 pl-2 text-xs", mine ? "border-brand-foreground/50 opacity-85" : "border-border-strong text-fg-muted")}>
                      <span className="block font-medium">{quoted.sender_name}</span>
                      <span className="line-clamp-2">{quoted.deleted_at ? "Message supprimé" : quoted.body || "Pièce jointe"}</span>
                    </p>
                  )}
                  {message.deleted_at ? <p>Message supprimé</p> : message.body && <p className="whitespace-pre-wrap break-words">{message.body}</p>}
                  {message.attachments.length > 0 && (
                    <ul className="mt-1.5 flex flex-col gap-1">
                      {message.attachments.map((a) => (
                        <li key={a.id}>
                          <button
                            type="button"
                            onClick={() => open(a)}
                            className={cn("focus-ring flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left text-xs transition-colors", mine ? "bg-black/10 hover:bg-black/20" : "bg-surface hover:bg-surface-raised")}
                          >
                            {isImage(a.mime_type) ? <ImageIcon className="size-4 shrink-0" aria-hidden /> : <FileText className="size-4 shrink-0" aria-hidden />}
                            <span className="min-w-0 flex-1 truncate font-medium">{a.name}</span>
                            <span className="shrink-0 opacity-75">{formatBytes(a.size_bytes)}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                  <p className={cn("mt-0.5 text-right text-[10px] tabular-nums", mine ? "opacity-75" : "text-fg-muted")}>
                    {message.edited_at && !message.deleted_at && "modifié · "}
                    {formatTime(message.created_at)}
                  </p>
                </div>
                {!message.deleted_at && (
                  <span className="flex shrink-0 gap-0.5 opacity-100 transition-opacity md:opacity-0 md:group-focus-within:opacity-100 md:group-hover:opacity-100">
                    <MessageTool label="Répondre" onClick={() => (setEditing(null), setReplyTo(message), input.current?.focus())}>
                      <CornerUpLeft aria-hidden />
                    </MessageTool>
                    {mine && (
                      <>
                        <MessageTool label="Modifier" onClick={() => (setReplyTo(null), setEditing(message), setText(message.body), input.current?.focus())}>
                          <Pencil aria-hidden />
                        </MessageTool>
                        <MessageTool label="Supprimer" onClick={() => remove(message)}>
                          <Trash2 aria-hidden />
                        </MessageTool>
                      </>
                    )}
                  </span>
                )}
              </div>
            </div>
          );
        })}
        <div ref={bottom} />
      </div>

      <form
        className="border-t border-border p-2 md:p-3"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {(replyTo || editing) && (
          <p className="mb-2 flex items-center gap-2 rounded-lg bg-surface-hover px-3 py-1.5 text-xs text-fg-secondary">
            {editing ? <Pencil className="size-3.5 shrink-0" aria-hidden /> : <CornerUpLeft className="size-3.5 shrink-0" aria-hidden />}
            <span className="min-w-0 flex-1 truncate">{editing ? "Modification de votre message" : `Réponse à ${replyTo!.sender_name} : ${replyTo!.body || "Pièce jointe"}`}</span>
            <button type="button" onClick={() => (setReplyTo(null), editing && setText(""), setEditing(null))} aria-label="Annuler" className="focus-ring grid size-6 place-items-center rounded">
              <X className="size-3.5" aria-hidden />
            </button>
          </p>
        )}
        {files.length > 0 && (
          <ul className="mb-2 flex flex-wrap gap-1.5">
            {files.map((file, i) => (
              <li key={`${file.name}-${i}`} className="flex max-w-full items-center gap-1.5 rounded-full border border-border px-2.5 py-1 text-xs text-fg-secondary">
                <Paperclip className="size-3 shrink-0" aria-hidden />
                <span className="min-w-0 truncate">{file.name}</span>
                <span className="shrink-0 text-fg-muted">{formatBytes(file.size)}</span>
                <button type="button" onClick={() => setFiles((prev) => prev.filter((_, j) => j !== i))} aria-label={`Retirer ${file.name}`} className="focus-ring grid size-5 place-items-center rounded-full">
                  <X className="size-3" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
        <div className="flex items-end gap-2">
          <input ref={fileInput} type="file" multiple hidden accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv" onChange={(e) => pick(e.target.files)} />
          {!editing && (
            <Button type="button" variant="ghost" size="touch" className="px-2.5" onClick={() => fileInput.current?.click()} disabled={sending || files.length >= ATTACHMENTS_PER_MESSAGE} aria-label="Joindre un fichier" title="Joindre un fichier (10 Mo au plus)">
              <Paperclip className="size-5" aria-hidden />
            </Button>
          )}
          <label className="min-w-0 flex-1">
            <span className="sr-only">Votre message</span>
            <textarea
              ref={input}
              rows={1}
              value={text}
              maxLength={MESSAGE_MAX_LENGTH}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                // Enter sends on a keyboard; Shift+Enter makes a new line. On a phone, Enter makes a new line.
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(pointer: fine)").matches) {
                  e.preventDefault();
                  void submit();
                }
              }}
              placeholder="Écrire un message"
              className="focus-ring max-h-32 min-h-11 w-full resize-none rounded-xl border border-border bg-surface-raised px-3 py-2.5 text-base text-fg placeholder:text-fg-muted [field-sizing:content] md:text-sm"
            />
          </label>
          <Button type="submit" variant="primary" size="touch" className="px-3" isLoading={sending} disabled={!text.trim() && files.length === 0} aria-label={editing ? "Enregistrer la modification" : "Envoyer"} title={editing ? "Enregistrer" : "Envoyer"}>
            <Send className="size-4" aria-hidden />
          </Button>
        </div>
      </form>
    </>
  );
}

function MessageTool({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} title={label} className="focus-ring grid size-7 place-items-center rounded-md text-fg-muted transition-colors hover:bg-surface-hover hover:text-fg [&>svg]:size-3.5">
      {children}
    </button>
  );
}
