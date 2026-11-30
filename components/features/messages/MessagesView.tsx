"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  Ban,
  BellOff,
  BellRing,
  CalendarDays,
  CalendarPlus,
  Check,
  ChevronDown,
  Copy,
  CornerUpLeft,
  Forward,
  Info,
  EllipsisVertical,
  FileText,
  Hash,
  ImageIcon,
  LogOut,
  MessageSquarePlus,
  MessageSquareText,
  MessagesSquare,
  Mic,
  Paperclip,
  Pencil,
  Phone,
  Pin,
  Plus,
  Search,
  SendHorizontal,
  Settings,
  Smile,
  SmilePlus,
  Star,
  Trash2,
  UsersRound,
  Video,
  X,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { AnchoredPopover } from "@/components/ui/anchored-popover";
import { roleLabel } from "@/components/features/hr/staff";
import { useActions } from "@/hooks/useActions";
import { avatarSrc } from "@/lib/avatar";
import { formatDate, formatTime } from "@/lib/datetime";
import { departmentLabel } from "@/lib/format";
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
import { signOutToLogin } from "@/lib/session";
import { cn } from "@/lib/utils";
import { createClient } from "@/utils/supabase/client";
import { attachmentLink, deleteMessage, editMessage, leaveConversation, markConversationRead, prepareAttachment, sendMessage, setConversationMuted, type AttachmentInput } from "@/app/message-actions";
import { NewChatPanel, type NewChatStep } from "./NewChatPanel";

export interface Thread {
  conversation: ConversationSummary;
  messages: Message[];
  members: (ChatPerson & { is_owner: boolean })[];
}

type Me = { staffId: number; name: string; username: string | null };

/** The sections of the messenger: the rail on a computer, the bottom bar on a phone. */
type Section = "chats" | "calls" | "meetings";
const SECTIONS: { id: Section; label: string; icon: ReactNode }[] = [
  { id: "chats", label: "Discussions", icon: <MessageSquareText aria-hidden /> },
  { id: "calls", label: "Appels", icon: <Phone aria-hidden /> },
  { id: "meetings", label: "Réunions", icon: <CalendarDays aria-hidden /> },
];

/** Filters above the list. */
type Filter = "all" | "unread" | "groups" | "channels";
const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "Toutes" },
  { id: "unread", label: "Non lues" },
  { id: "groups", label: "Groupes" },
  { id: "channels", label: "Canaux" },
];
const matchesFilter = (c: ConversationSummary, filter: Filter) =>
  filter === "all" || (filter === "unread" ? c.unread > 0 : filter === "groups" ? c.kind === "group" : c.kind === "channel");

const ICON_BUTTON = "focus-ring grid size-10 shrink-0 place-items-center rounded-full text-fg-secondary transition-colors hover:bg-surface-hover hover:text-fg disabled:opacity-50 [&>svg]:size-5";

/**
 * Messaging, laid out like a messenger and on the whole screen (the app's menu and
 * bars step aside for it, AppShell): a rail of sections, the conversations, and the
 * open one; on a phone, one screen at a time. Messages arrive live: the database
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
  backHref,
}: {
  me: Me;
  conversations: ConversationSummary[];
  thread: Thread | null;
  people: ChatPerson[];
  openChannels: { id: number; name: string }[];
  departments: { value: string; label: string }[];
  canCreateChannels: boolean;
  /** Where the back arrow leads: the role's home page. */
  backHref: string;
}) {
  const router = useRouter();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [section, setSection] = useState<Section>("chats");
  const [newChat, setNewChat] = useState<NewChatStep | null>(null);
  const activeId = thread?.conversation.id ?? null;
  // every sender's username, members or not (someone who left still wrote what they wrote)
  const usernames = useMemo(() => new Map(people.map((p) => [p.id, p.username])), [people]);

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
    return conversations.filter((c) => matchesFilter(c, filter) && (!q || conversationTitle(c).toLocaleLowerCase("fr").includes(q)));
  }, [conversations, search, filter]);

  const openSection = (next: Section) => {
    setSection(next);
    setNewChat(null);
  };

  return (
    <div className="grid h-full min-h-0 grid-cols-1 overflow-hidden bg-surface pb-[var(--safe-bottom)] pt-[var(--safe-top)] md:grid-cols-[4rem_minmax(20rem,28rem)_minmax(0,1fr)]">
      {/* the rail (computer) */}
      <nav aria-label="Messagerie" className="hidden flex-col items-center gap-1 border-r border-border bg-surface-raised py-3 md:flex">
        <Link href={backHref} aria-label="Retour à l’application" title="Retour à l’application" className={ICON_BUTTON}>
          <ArrowLeft aria-hidden />
        </Link>
        <span className="my-2 h-px w-8 bg-border" aria-hidden />
        {SECTIONS.map((s) => (
          <RailButton key={s.id} label={s.label} active={section === s.id} onClick={() => openSection(s.id)} badge={s.id === "chats" ? conversations.filter((c) => c.unread > 0 && !c.muted).length : 0}>
            {s.icon}
          </RailButton>
        ))}
        <span className="flex-1" />
        <Link href="/settings" aria-label={`Paramètres : ${me.name}`} title="Paramètres" className="focus-ring grid size-10 place-items-center rounded-full">
          <Avatar src={avatarSrc({ username: me.username })} name={me.name} />
        </Link>
      </nav>

      <aside className={cn("flex min-h-0 flex-col border-border md:border-r", activeId !== null && "hidden md:flex")} aria-label="Discussions">
        {newChat ? (
          <NewChatPanel
            step={newChat}
            onStep={setNewChat}
            onClose={() => setNewChat(null)}
            meId={me.staffId}
            people={people}
            openChannels={openChannels}
            departments={departments}
            canCreateChannels={canCreateChannels}
            onOpened={(conversationId) => {
              setNewChat(null);
              router.push(`/messages/${conversationId}`);
            }}
          />
        ) : (
          <>
            <div className="flex h-16 shrink-0 items-center gap-1 pl-2 pr-3 md:pl-4">
              <Link href={backHref} aria-label="Retour à l’application" className={cn(ICON_BUTTON, "md:hidden")}>
                <ArrowLeft aria-hidden />
              </Link>
              <h1 className="min-w-0 flex-1 truncate text-[22px] font-semibold tracking-tight text-fg">{SECTIONS.find((s) => s.id === section)!.label}</h1>
              {section === "chats" && (
                <>
                  <ListMenu onNewGroup={() => setNewChat("group")} onChannels={() => setNewChat("channel")} />
                  <button
                    type="button"
                    onClick={() => setNewChat("start")}
                    aria-label="Nouvelle discussion"
                    title="Nouvelle discussion"
                    className="focus-ring ml-1 grid size-10 shrink-0 place-items-center rounded-full bg-[var(--chat-accent)] text-white transition-opacity hover:opacity-90 [&>svg]:size-5"
                  >
                    <MessageSquarePlus aria-hidden />
                  </button>
                </>
              )}
            </div>

            {section === "chats" ? (
              <>
                <div className="px-3 pb-2">
                  <label className="relative block">
                    <span className="sr-only">Rechercher une discussion</span>
                    <Search className="pointer-events-none absolute left-4 top-1/2 size-4 -translate-y-1/2 text-fg-muted" aria-hidden />
                    <input
                      type="search"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Rechercher une discussion"
                      className="h-10 w-full rounded-full border-2 border-transparent bg-surface-hover pl-11 pr-4 text-base text-fg outline-none placeholder:text-fg-muted focus:border-[var(--chat-accent)] md:text-sm"
                    />
                  </label>
                </div>
                <div className="flex gap-2 overflow-x-auto px-3 pb-2" role="radiogroup" aria-label="Filtrer les discussions">
                  {FILTERS.map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      role="radio"
                      aria-checked={filter === f.id}
                      onClick={() => setFilter(f.id)}
                      className={cn(
                        "focus-ring h-8 shrink-0 rounded-full border px-3.5 text-sm transition-colors",
                        filter === f.id ? "border-transparent bg-[var(--chat-chip)] font-medium text-[var(--chat-chip-fg)]" : "border-border text-fg-secondary hover:bg-surface-hover"
                      )}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <ul className="chat-scroll min-h-0 flex-1 overflow-y-auto px-2 pb-2">
                  {shown.length === 0 && (
                    <li className="px-6 py-12 text-center">
                      <MessagesSquare className="mx-auto size-8 text-fg-subtle" aria-hidden />
                      <p className="mt-3 text-sm font-medium text-fg">{search || filter !== "all" ? "Aucune discussion ici" : "Aucune discussion"}</p>
                      {!search && filter === "all" && <p className="mt-1 text-sm text-fg-muted">Écrivez à un collègue avec le bouton vert.</p>}
                    </li>
                  )}
                  {shown.map((c) => (
                    <li key={c.id}>
                      <ConversationRow conversation={c} active={c.id === activeId} myName={me.name} />
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <ComingSoon section={section} />
            )}
          </>
        )}

        {/* the sections (phone) */}
        {!newChat && (
          <nav aria-label="Messagerie" className="grid shrink-0 grid-cols-3 border-t border-border md:hidden">
            {SECTIONS.map((s) => (
              <button
                key={s.id}
                type="button"
                onClick={() => openSection(s.id)}
                aria-current={section === s.id ? "page" : undefined}
                className={cn("focus-ring flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-medium", section === s.id ? "text-fg" : "text-fg-muted")}
              >
                <span className={cn("grid h-8 w-14 place-items-center rounded-full [&>svg]:size-5", section === s.id && "bg-[var(--chat-chip)] text-[var(--chat-chip-fg)]")}>{s.icon}</span>
                {s.label}
              </button>
            ))}
          </nav>
        )}
      </aside>

      {/* the open conversation: on a phone, in place of the list */}
      <section className={cn("min-h-0 flex-col", activeId === null ? "hidden md:flex" : "flex")} aria-label={thread ? conversationTitle(thread.conversation) : "Discussion"}>
        {thread ? (
          <ThreadPane key={thread.conversation.id} me={me} thread={thread} usernames={usernames} />
        ) : (
          <div className="grid flex-1 place-items-center border-b-[6px] border-[var(--chat-accent)] bg-surface-raised p-6">
            <div className="max-w-md text-center">
              <span className="mx-auto grid size-20 place-items-center rounded-full bg-surface-hover text-fg-muted [&>svg]:size-9">
                <MessagesSquare aria-hidden />
              </span>
              <p className="mt-6 text-2xl font-light text-fg">Messagerie de l’hôtel</p>
              <p className="mt-3 text-sm text-fg-muted">Écrivez à un collègue, à un groupe ou à tout un service. Seuls les membres d’une discussion peuvent la lire.</p>
            </div>
          </div>
        )}
      </section>
    </div>
  );
}

function RailButton({ label, active, onClick, badge, children }: { label: string; active: boolean; onClick: () => void; badge: number; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={badge ? `${label} : ${badge} non lues` : label}
      aria-current={active ? "page" : undefined}
      title={label}
      className={cn("focus-ring relative grid size-10 place-items-center rounded-full transition-colors [&>svg]:size-5", active ? "bg-surface-hover text-fg" : "text-fg-muted hover:bg-surface-hover hover:text-fg")}
    >
      {children}
      {badge > 0 && (
        <span className="absolute -right-0.5 -top-0.5 grid h-[18px] min-w-[18px] place-items-center rounded-full bg-[var(--chat-unread)] px-1 text-[10px] font-semibold text-[var(--chat-unread-fg)]" aria-hidden>
          {badge > 99 ? "99+" : badge}
        </span>
      )}
    </button>
  );
}

/** ⋮ of the list: start a group, the channels, the settings, signing out. */
function ListMenu({ onNewGroup, onChannels }: { onNewGroup: () => void; onChannels: () => void }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const pick = (action: () => void) => () => {
    setOpen(false);
    action();
  };
  return (
    <>
      <button ref={anchor} type="button" onClick={() => setOpen(true)} aria-label="Menu" title="Menu" aria-haspopup="menu" aria-expanded={open} className={ICON_BUTTON}>
        <EllipsisVertical aria-hidden />
      </button>
      <AnchoredPopover open={open} onClose={() => setOpen(false)} anchorRef={anchor} align="end" role="menu" aria-label="Menu" className="w-56 p-1">
        <MenuItem icon={<UsersRound />} label="Nouveau groupe" onClick={pick(onNewGroup)} />
        <MenuItem icon={<Hash />} label="Canaux" onClick={pick(onChannels)} />
        <MenuItem icon={<Settings />} label="Paramètres" onClick={pick(() => router.push("/settings"))} />
        <span className="my-1 block h-px bg-border" aria-hidden />
        <MenuItem icon={<LogOut />} label="Se déconnecter" onClick={pick(() => void signOutToLogin())} />
      </AnchoredPopover>
    </>
  );
}

function ConversationRow({ conversation: c, active, myName }: { conversation: ConversationSummary; active: boolean; myName: string }) {
  const unread = c.unread > 0;
  return (
    <Link
      href={`/messages/${c.id}`}
      aria-current={active ? "page" : undefined}
      className={cn("focus-ring flex h-[4.5rem] items-center gap-3 rounded-xl px-3 transition-colors", active ? "bg-surface-hover" : "hover:bg-surface-hover/60")}
    >
      <ConversationAvatar conversation={c} size="lg" />
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-baseline gap-2">
          <span className="min-w-0 flex-1 truncate text-base text-fg">{conversationTitle(c)}</span>
          <span className={cn("shrink-0 text-xs tabular-nums", unread && !c.muted ? "font-medium text-[var(--chat-unread)]" : "text-fg-muted")}>{shortWhen(c.last_message_at)}</span>
        </span>
        <span className="flex items-center gap-2">
          <span className={cn("min-w-0 flex-1 truncate text-sm", unread ? "text-fg-secondary" : "text-fg-muted")}>{lastMessagePreview(c, myName)}</span>
          {c.muted && <BellOff className="size-3.5 shrink-0 text-fg-subtle" aria-label="En sourdine" />}
          {unread && (
            <span className={cn("grid h-5 min-w-5 shrink-0 place-items-center rounded-full px-1.5 text-[11px] font-semibold tabular-nums", c.muted ? "bg-surface-hover text-fg-muted" : "bg-[var(--chat-unread)] text-[var(--chat-unread-fg)]")}>
              {c.unread > 99 ? "99+" : c.unread}
              <span className="sr-only"> non lus</span>
            </span>
          )}
        </span>
      </span>
    </Link>
  );
}

/** The Appels and Réunions sections, until they exist. */
function ComingSoon({ section }: { section: Exclude<Section, "chats"> }) {
  const calls = section === "calls";
  return (
    <div className="flex flex-1 flex-col items-center px-6 pt-16 text-center">
      <span className="grid size-16 place-items-center rounded-full bg-surface-hover text-fg-muted [&>svg]:size-7">{calls ? <Phone aria-hidden /> : <CalendarPlus aria-hidden />}</span>
      <p className="mt-4 text-base font-medium text-fg">{calls ? "Appels vocaux et vidéo" : "Réunions"}</p>
      <p className="mt-1 max-w-72 text-sm text-fg-muted">
        {calls ? "Appelez un collègue ou un groupe depuis une discussion, et retrouvez ici vos appels. Bientôt disponible." : "Planifiez une réunion, retrouvez-la dans le calendrier et rejoignez-la en vidéo. Bientôt disponible."}
      </p>
    </div>
  );
}

/** "14:05" today, "Hier", else "28/11". */
function shortWhen(instant: string): string {
  const day = formatDate(instant);
  if (day === formatDate(Date.now())) return formatTime(instant);
  if (day === formatDate(Date.now() - 864e5)) return "Hier";
  return day.slice(0, 5);
}

/** "Aujourd’hui", "Hier", else the date: the label between days. */
function dayLabel(day: string): string {
  if (day === formatDate(Date.now())) return "Aujourd’hui";
  if (day === formatDate(Date.now() - 864e5)) return "Hier";
  return day;
}

/** A steady colour per person for their name in groups (hue from their number). */
function nameColor(staffId: number | null): string {
  const hue = (((staffId ?? 0) * 137) % 360 + 360) % 360;
  return `hsl(${hue} 65% var(--chat-name-lightness))`;
}

function ConversationAvatar({ conversation, size }: { conversation: ConversationSummary; size: "md" | "lg" }) {
  const box = size === "lg" ? "size-12" : "size-10";
  if (conversation.kind === "direct") {
    return <Avatar src={avatarSrc({ username: conversation.other_username })} name={conversationTitle(conversation)} size="md" className={box} />;
  }
  return (
    <span className={cn("grid shrink-0 place-items-center rounded-full bg-surface-hover text-fg-muted [&>svg]:size-5", box)} aria-hidden>
      {conversation.kind === "channel" ? <Hash /> : <UsersRound />}
    </span>
  );
}

/**
 * The line under a conversation's name: for a person, their job and service; for a
 * group, who is in it ("Amira, Sami, Vous"); for a channel, what it is for.
 */
function headerLine(thread: Thread, me: Me): string {
  const { conversation, members } = thread;
  if (conversation.kind === "direct") {
    const other = members.find((m) => m.id !== me.staffId);
    return other ? `${roleLabel(other.role)} · ${departmentLabel(other.department)}` : conversationKindLabel(conversation);
  }
  if (conversation.kind === "group") {
    const names = members
      .filter((m) => m.id !== me.staffId)
      .map((m) => m.full_name.split(" ")[0])
      .sort((a, b) => a.localeCompare(b, "fr"));
    return [...names, "Vous"].join(", ");
  }
  return conversationKindLabel(conversation);
}

/* ───────────── the open conversation ───────────── */

function ThreadPane({ me, thread, usernames }: { me: Me; thread: Thread; usernames: Map<number, string | null> }) {
  const router = useRouter();
  const { run, flash, isPending } = useActions();
  const { conversation, messages } = thread;
  const [text, setText] = useState("");
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editing, setEditing] = useState<Message | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  const [sending, setSending] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  const byId = useMemo(() => new Map(messages.map((m) => [m.id, m])), [messages]);
  const lastId = messages.at(-1)?.id ?? 0;
  const canLeave = conversation.kind === "group" || (conversation.kind === "channel" && conversation.is_public);
  const isGroup = conversation.kind !== "direct";
  const somethingToSend = Boolean(text.trim()) || files.length > 0;

  // Newest message in view, and the conversation marked read, each time one arrives.
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
    if (conversation.unread > 0 || lastId) void markConversationRead(conversation.id).then(() => conversation.unread > 0 && router.refresh());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastId, conversation.id]);

  const refusal = (file: File) => (file.size > ATTACHMENT_MAX_BYTES ? `${file.name} dépasse 10 Mo.` : `${file.name} : ce type de fichier n’est pas accepté.`);
  const pick = (list: FileList | null) => {
    const picked = [...(list ?? [])];
    const refused = picked.find((f) => !isAllowedAttachment(f.type) || f.size > ATTACHMENT_MAX_BYTES);
    if (refused) flash("danger", refusal(refused));
    setFiles((prev) => [...prev, ...picked.filter((f) => isAllowedAttachment(f.type) && f.size <= ATTACHMENT_MAX_BYTES)].slice(0, ATTACHMENTS_PER_MESSAGE));
    if (fileInput.current) fileInput.current.value = "";
  };

  /** Puts an emoji where the cursor is. */
  const insert = (emoji: string) => {
    const el = input.current;
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    setText((t) => (t.slice(0, start) + emoji + t.slice(end)).slice(0, MESSAGE_MAX_LENGTH));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + emoji.length, start + emoji.length);
    });
  };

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

  const openAttachment = (attachment: Attachment) =>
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

  const reply = (message: Message) => {
    setEditing(null);
    setReplyTo(message);
    input.current?.focus();
  };
  const edit = (message: Message) => {
    setReplyTo(null);
    setEditing(message);
    setText(message.body);
    input.current?.focus();
  };

  let previousDay = "";
  return (
    <>
      <header className="flex h-16 shrink-0 items-center gap-3 bg-surface-raised px-2 md:px-4">
        <Link href="/messages" aria-label="Retour aux discussions" className={cn(ICON_BUTTON, "md:hidden")}>
          <ArrowLeft aria-hidden />
        </Link>
        <ConversationAvatar conversation={conversation} size="md" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-medium leading-tight text-fg">{conversationTitle(conversation)}</h2>
          <p className="truncate text-[13px] leading-tight text-fg-muted">{headerLine(thread, me)}</p>
        </div>
        <SoonButton
          label={isGroup ? "Appel de groupe" : "Appeler"}
          soon="Appels vocaux et vidéo : bientôt disponibles dans la messagerie."
          className="w-auto gap-0.5 rounded-full px-2.5 [&>svg:first-child]:size-5 [&>svg:last-child]:size-3.5"
        >
          <Video aria-hidden />
          <ChevronDown aria-hidden />
        </SoonButton>
        <span className="mx-1 hidden h-6 w-px bg-border sm:block" aria-hidden />
        <SoonButton label="Rechercher dans la discussion" soon="La recherche dans les messages arrive bientôt." className="hidden sm:grid">
          <Search aria-hidden />
        </SoonButton>
        <ThreadMenu
          muted={conversation.muted}
          canLeave={canLeave}
          disabled={isPending}
          onToggleMute={() =>
            run(async () => {
              const res = await setConversationMuted(conversation.id, !conversation.muted);
              if (res.success) router.refresh();
              else flash("danger", res.error || "Impossible de changer le réglage.");
            })
          }
          onLeave={() =>
            run(async () => {
              const res = await leaveConversation(conversation.id);
              if (res.success) router.push("/messages");
              else flash("danger", res.error || "Impossible de quitter la discussion.");
            })
          }
        />
      </header>

      <div className="chat-wallpaper chat-scroll min-h-0 flex-1 overflow-y-auto" role="log" aria-live="polite">
        <div className="flex flex-col px-3 py-3 md:px-[5%]">
          {messages.length === 0 && (
            <p className="mx-auto mt-8 rounded-lg bg-surface px-4 py-2 text-center text-sm text-fg-muted shadow-sm">Aucun message pour l’instant. Écrivez le premier.</p>
          )}
          {messages.map((message, i) => {
            const day = formatDate(message.created_at);
            const newDay = day !== previousDay;
            previousDay = day;
            const prev = messages[i - 1];
            const firstOfRun = newDay || !prev || prev.sender_staff_id !== message.sender_staff_id;
            return (
              <div key={message.id} className="flex flex-col">
                {newDay && <p className="my-3 self-center rounded-lg bg-surface px-3 py-1 text-xs font-medium text-fg-secondary shadow-sm">{dayLabel(day)}</p>}
                <Bubble
                  message={message}
                  mine={message.sender_staff_id === me.staffId}
                  firstOfRun={firstOfRun}
                  showSender={isGroup}
                  username={message.sender_staff_id ? usernames.get(message.sender_staff_id) ?? null : null}
                  quoted={message.reply_to_id ? byId.get(message.reply_to_id) : undefined}
                  onOpenAttachment={openAttachment}
                  onReply={reply}
                  onEdit={edit}
                  onDelete={remove}
                />
              </div>
            );
          })}
          <div ref={bottom} />
        </div>
      </div>

      <form
        className="shrink-0 bg-[var(--chat-bg)] px-2 pb-2 pt-1 md:px-4 md:pb-3"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {(replyTo || editing || files.length > 0) && (
          <div className="mb-1 rounded-t-2xl bg-surface-hover px-2 pt-2">
            {(replyTo || editing) && (
              <div className="flex items-center gap-2 rounded-lg bg-[var(--chat-quote)] py-1.5 pl-3 pr-1 text-sm" style={{ boxShadow: `inset 4px 0 0 ${editing ? "var(--chat-accent)" : nameColor(replyTo!.sender_staff_id)}` }}>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-medium" style={{ color: editing ? "var(--chat-accent)" : nameColor(replyTo!.sender_staff_id) }}>
                    {editing ? "Modifier le message" : replyTo!.sender_staff_id === me.staffId ? "Vous" : replyTo!.sender_name}
                  </span>
                  <span className="block truncate text-fg-secondary">{(editing ?? replyTo)!.body || "Pièce jointe"}</span>
                </span>
                <button
                  type="button"
                  onClick={() => {
                    if (editing) setText("");
                    setReplyTo(null);
                    setEditing(null);
                  }}
                  aria-label="Annuler"
                  className="focus-ring grid size-8 shrink-0 place-items-center rounded-full text-fg-muted hover:bg-surface hover:text-fg"
                >
                  <X className="size-4" aria-hidden />
                </button>
              </div>
            )}
            {files.length > 0 && (
              <ul className="flex flex-wrap gap-1.5 pb-1 pt-1.5">
                {files.map((file, i) => (
                  <li key={`${file.name}-${i}`} className="flex max-w-full items-center gap-1.5 rounded-full bg-surface py-1 pl-3 pr-1 text-xs text-fg-secondary">
                    <Paperclip className="size-3 shrink-0" aria-hidden />
                    <span className="min-w-0 truncate">{file.name}</span>
                    <span className="shrink-0 text-fg-muted">{formatBytes(file.size)}</span>
                    <button type="button" onClick={() => setFiles((prev) => prev.filter((_, j) => j !== i))} aria-label={`Retirer ${file.name}`} className="focus-ring grid size-6 place-items-center rounded-full hover:bg-surface-hover">
                      <X className="size-3" aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}

        {/* one pill: attach, emoji, the text, then the microphone or send */}
        <div className="flex min-h-12 items-end gap-0.5 rounded-3xl bg-surface-hover px-1.5">
          <input ref={fileInput} type="file" multiple hidden accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv" onChange={(e) => pick(e.target.files)} />
          {!editing && (
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              disabled={sending || files.length >= ATTACHMENTS_PER_MESSAGE}
              aria-label="Joindre un fichier"
              title="Joindre un fichier (10 Mo au plus)"
              className="focus-ring my-0.5 grid size-11 shrink-0 place-items-center rounded-full text-fg-secondary transition-colors hover:text-fg disabled:opacity-40 [&>svg]:size-[22px]"
            >
              <Paperclip aria-hidden />
            </button>
          )}
          <EmojiButton onPick={insert} />
          <label className="min-w-0 flex-1 self-center">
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
              className="block max-h-36 w-full resize-none bg-transparent px-1.5 py-3 text-base leading-6 text-fg outline-none placeholder:text-fg-muted [field-sizing:content] md:text-[15px]"
            />
          </label>
          {somethingToSend || editing ? (
            <button
              type="submit"
              disabled={sending || !somethingToSend}
              aria-label={editing ? "Enregistrer la modification" : "Envoyer"}
              title={editing ? "Enregistrer" : "Envoyer"}
              className="focus-ring my-0.5 grid size-11 shrink-0 place-items-center rounded-full text-[var(--chat-accent)] transition-opacity disabled:opacity-40 [&>svg]:size-6"
            >
              {editing ? <Check aria-hidden /> : <SendHorizontal aria-hidden className={cn(sending && "animate-pulse")} />}
            </button>
          ) : (
            <SoonButton label="Message vocal" soon="Les messages vocaux arrivent bientôt." className="my-0.5 size-11 [&>svg]:size-[22px]">
              <Mic aria-hidden />
            </SoonButton>
          )}
        </div>
      </form>
    </>
  );
}

/** The quick reactions offered on a message. */
const REACTIONS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

/** A small set of everyday emojis; a phone's keyboard has the rest. */
const EMOJIS = "😀 😂 😊 😍 😘 😉 😎 🤔 😅 😢 😭 😡 🙏 👍 👎 👏 🙌 💪 👌 ✌️ 🤝 👋 ❤️ 🔥 ⭐ ✅ ❌ ⚠️ 🎉 🎂 ☕ 🍽️ 🛏️ 🧹 🔧 🔑 🧳 🚿 📞 📅 ⏰ 📌".split(" ");

function EmojiButton({ onPick }: { onPick: (emoji: string) => void }) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button
        ref={anchor}
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Émojis"
        title="Émojis"
        aria-haspopup="dialog"
        aria-expanded={open}
        className="focus-ring my-0.5 grid size-11 shrink-0 place-items-center rounded-full text-fg-secondary transition-colors hover:text-fg [&>svg]:size-[22px]"
      >
        <Smile aria-hidden />
      </button>
      <AnchoredPopover open={open} onClose={() => setOpen(false)} anchorRef={anchor} role="dialog" aria-label="Émojis" className="w-[19rem] p-2">
        <div className="grid grid-cols-8 gap-0.5">
          {EMOJIS.map((e) => (
            <button key={e} type="button" onClick={() => onPick(e)} aria-label={e} className="focus-ring grid size-9 place-items-center rounded-lg text-xl hover:bg-surface-hover">
              {e}
            </button>
          ))}
        </div>
      </AnchoredPopover>
    </>
  );
}

/** The conversation's other settings, behind ⋮: a meeting, the alerts, leaving. */
function ThreadMenu({ muted, canLeave, disabled, onToggleMute, onLeave }: { muted: boolean; canLeave: boolean; disabled: boolean; onToggleMute: () => void; onLeave: () => void }) {
  const [open, setOpen] = useState(false);
  const [soon, setSoon] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const close = () => {
    setOpen(false);
    setSoon(false);
  };
  return (
    <>
      <button ref={anchor} type="button" onClick={() => setOpen(true)} disabled={disabled} aria-label="Plus d’options" title="Plus d’options" aria-haspopup="menu" aria-expanded={open} className={ICON_BUTTON}>
        <EllipsisVertical aria-hidden />
      </button>
      <AnchoredPopover open={open} onClose={close} anchorRef={anchor} align="end" role="menu" aria-label="Options de la discussion" className="w-60 p-1">
        {soon ? (
          <p className="px-3 py-2.5 text-sm text-fg-secondary">Planifier une réunion avec les membres : bientôt disponible.</p>
        ) : (
          <>
            <MenuItem icon={<CalendarPlus />} label="Planifier une réunion" badge="Bientôt" onClick={() => setSoon(true)} />
            <MenuItem icon={muted ? <BellRing /> : <BellOff />} label={muted ? "Réactiver les alertes" : "Mettre en sourdine"} onClick={() => (close(), onToggleMute())} />
            {canLeave && <MenuItem icon={<LogOut />} label="Quitter la discussion" tone="danger" onClick={() => (close(), onLeave())} />}
          </>
        )}
      </AnchoredPopover>
    </>
  );
}

/**
 * A button for what is coming (calls, meetings, voice messages, search): it is there,
 * and says so when pressed instead of doing nothing.
 */
function SoonButton({ label, soon, className, children }: { label: string; soon: string; className?: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={anchor} type="button" onClick={() => setOpen(true)} aria-label={`${label} (bientôt disponible)`} title={label} aria-haspopup="dialog" aria-expanded={open} className={cn(ICON_BUTTON, "flex", className)}>
        {children}
      </button>
      <AnchoredPopover open={open} onClose={() => setOpen(false)} anchorRef={anchor} align="end" role="status" className="w-64 p-3">
        <p className="text-sm font-medium text-fg">{label}</p>
        <p className="mt-0.5 text-sm text-fg-muted">{soon}</p>
      </AnchoredPopover>
    </>
  );
}

/* ───────────── one message ───────────── */

function Bubble({
  message,
  mine,
  firstOfRun,
  showSender,
  username,
  quoted,
  onOpenAttachment,
  onReply,
  onEdit,
  onDelete,
}: {
  message: Message;
  mine: boolean;
  firstOfRun: boolean;
  /** Groups and channels: the sender's name and face on the first message of their run. */
  showSender: boolean;
  username: string | null;
  quoted?: Message;
  onOpenAttachment: (a: Attachment) => void;
  onReply: (m: Message) => void;
  onEdit: (m: Message) => void;
  onDelete: (m: Message) => void;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [reactOpen, setReactOpen] = useState(false);
  const [soonNote, setSoonNote] = useState<string | null>(null);
  const bubble = useRef<HTMLDivElement>(null);
  const deleted = message.deleted_at !== null;
  const { flash } = useActions();
  const closeMenu = () => {
    setMenuOpen(false);
    setSoonNote(null);
  };
  const copy = async () => {
    closeMenu();
    try {
      await navigator.clipboard.writeText(message.body);
      flash("success", "Message copié.");
    } catch {
      flash("danger", "Impossible de copier le message.");
    }
  };
  const soon = (what: string) => () => setSoonNote(`${what} : bientôt disponible.`);
  const reactSoon = () => {
    setReactOpen(false);
    flash("success", "Les réactions arrivent bientôt.");
  };
  const withFace = showSender && !mine;
  const time = `${message.edited_at && !deleted ? "modifié " : ""}${formatTime(message.created_at)}`;
  const color = nameColor(message.sender_staff_id);

  // A phone has no hover: a tap on the bubble opens its menu.
  const tapToOpen = () => {
    if (!deleted && window.matchMedia("(hover: none)").matches) setMenuOpen(true);
  };

  // time, and for my messages a tick: sent (read receipts are not tracked)
  const meta = (
    <>
      {time}
      {mine && !deleted && <Check className="ml-0.5 inline size-3.5 -translate-y-px" aria-label="Envoyé" />}
    </>
  );

  return (
    <div className={cn("flex items-start gap-2", mine ? "justify-end" : "justify-start", firstOfRun ? "mt-3" : "mt-0.5")}>
      {withFace && <span className="w-8 shrink-0">{firstOfRun && <Avatar src={avatarSrc({ username })} name={message.sender_name} />}</span>}
      <div
        ref={bubble}
        onClick={tapToOpen}
        className={cn(
          "group relative max-w-[85%] rounded-lg px-2 pb-1.5 pt-1.5 text-[14.5px] leading-[1.35] shadow-[0_1px_0.5px_rgba(0,0,0,0.13)] md:max-w-[65%]",
          mine ? "bg-[var(--chat-mine)] text-[var(--chat-mine-fg)]" : "bg-[var(--chat-theirs)] text-[var(--chat-theirs-fg)]",
          firstOfRun && (mine ? "chat-tail-mine rounded-tr-none" : "chat-tail-theirs rounded-tl-none")
        )}
      >
        {withFace && firstOfRun && (
          <p className="mb-0.5 truncate pr-6 text-[13px] font-medium" style={{ color }}>
            {message.sender_name}
          </p>
        )}

        {quoted && !deleted && (
          <div className="mb-1 flex overflow-hidden rounded-md bg-[var(--chat-quote)]">
            <span className="w-1 shrink-0" style={{ background: nameColor(quoted.sender_staff_id) }} aria-hidden />
            <span className="min-w-0 px-2 py-1">
              <span className="block truncate text-xs font-medium" style={{ color: nameColor(quoted.sender_staff_id) }}>
                {quoted.sender_name}
              </span>
              <span className="line-clamp-2 text-[13px] text-[var(--chat-meta)]">{quoted.deleted_at ? "Message supprimé" : quoted.body || "Pièce jointe"}</span>
            </span>
          </div>
        )}

        {message.attachments.length > 0 && !deleted && (
          <ul className="mb-1 flex flex-col gap-1">
            {message.attachments.map((a) => (
              <li key={a.id}>
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onOpenAttachment(a);
                  }}
                  className="focus-ring flex w-full min-w-48 items-center gap-2.5 rounded-md bg-[var(--chat-quote)] px-2.5 py-2 text-left transition-opacity hover:opacity-85"
                >
                  <span className="grid size-8 shrink-0 place-items-center rounded bg-black/15 [&>svg]:size-4">{isImage(a.mime_type) ? <ImageIcon aria-hidden /> : <FileText aria-hidden />}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-medium">{a.name}</span>
                    <span className="block text-[11px] text-[var(--chat-meta)]">{formatBytes(a.size_bytes)}</span>
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}

        {/* the time sits in the bottom corner; the invisible spacer keeps the last line clear of it */}
        <p className={cn("whitespace-pre-wrap break-words", deleted && "italic text-[var(--chat-meta)]")}>
          {deleted ? (
            <>
              <Ban className="mr-1 inline size-3.5 -translate-y-px" aria-hidden />
              Message supprimé
            </>
          ) : (
            message.body
          )}
          <span className="invisible inline-block select-none pl-3 text-[11px]" aria-hidden>
            {meta}
          </span>
        </p>
        <span className="absolute bottom-1 right-2 text-[11px] tabular-nums text-[var(--chat-meta)]">{meta}</span>

        {!deleted && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setMenuOpen(true);
            }}
            aria-label="Actions sur le message"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            className={cn(
              "focus-ring absolute right-1 top-1 grid size-6 place-items-center rounded-full text-[var(--chat-meta)] opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:hidden",
              mine ? "bg-[var(--chat-mine)]" : "bg-[var(--chat-theirs)]",
              menuOpen && "opacity-100"
            )}
          >
            <ChevronDown className="size-4" aria-hidden />
          </button>
        )}
        {/* react: a face beside the bubble, on the free side (computer) */}
        {!deleted && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              setReactOpen(true);
            }}
            aria-label="Réagir"
            title="Réagir"
            className={cn(
              "focus-ring absolute top-1/2 grid size-8 -translate-y-1/2 place-items-center rounded-full text-fg-muted opacity-0 transition-opacity hover:bg-surface hover:text-fg focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:hidden",
              mine ? "-left-10" : "-right-10",
              reactOpen && "opacity-100"
            )}
          >
            <SmilePlus className="size-5" aria-hidden />
          </button>
        )}
        <AnchoredPopover open={reactOpen} onClose={() => setReactOpen(false)} anchorRef={bubble} align={mine ? "end" : "start"} role="dialog" aria-label="Réagir au message" className="rounded-full p-1">
          <div className="flex items-center gap-0.5">
            {REACTIONS.map((r) => (
              <button
                key={r}
                type="button"
                aria-label={`Réagir ${r} (bientôt disponible)`}
                title="Les réactions arrivent bientôt"
                onClick={reactSoon}
                className="focus-ring grid size-10 place-items-center rounded-full text-2xl transition-transform hover:scale-110 hover:bg-surface-hover"
              >
                {r}
              </button>
            ))}
            <span className="mx-0.5 h-6 w-px bg-border" aria-hidden />
            <button type="button" aria-label="Plus de réactions (bientôt disponible)" onClick={reactSoon} className="focus-ring grid size-10 place-items-center rounded-full bg-surface-hover text-fg-secondary hover:text-fg">
              <Plus className="size-5" aria-hidden />
            </button>
          </div>
        </AnchoredPopover>

        <AnchoredPopover open={menuOpen} onClose={closeMenu} anchorRef={bubble} align={mine ? "end" : "start"} role="menu" aria-label="Actions sur le message" className="w-56 p-1">
          {soonNote ? (
            <p className="px-3 py-2.5 text-sm text-fg-secondary">{soonNote}</p>
          ) : (
            <>
              <MenuItem icon={<Info />} label="Infos du message" badge="Bientôt" onClick={soon("Les infos du message")} />
              <MenuItem icon={<CornerUpLeft />} label="Répondre" onClick={() => (closeMenu(), onReply(message))} />
              {message.body && <MenuItem icon={<Copy />} label="Copier" onClick={() => void copy()} />}
              <MenuItem icon={<SmilePlus />} label="Réagir" onClick={() => (closeMenu(), setReactOpen(true))} />
              <MenuItem icon={<Forward />} label="Transférer" badge="Bientôt" onClick={soon("Transférer un message")} />
              <MenuItem icon={<Pin />} label="Épingler" badge="Bientôt" onClick={soon("Épingler un message")} />
              <MenuItem icon={<Star />} label="Important" badge="Bientôt" onClick={soon("Marquer un message important")} />
              {mine && (
                <>
                  <MenuItem icon={<Pencil />} label="Modifier" onClick={() => (closeMenu(), onEdit(message))} />
                  <span className="my-1 block h-px bg-border" aria-hidden />
                  <MenuItem icon={<Trash2 />} label="Supprimer" tone="danger" onClick={() => (closeMenu(), onDelete(message))} />
                </>
              )}
            </>
          )}
        </AnchoredPopover>
      </div>
    </div>
  );
}

function MenuItem({ icon, label, onClick, tone, badge }: { icon: ReactNode; label: string; onClick: () => void; tone?: "danger"; badge?: string }) {
  return (
    <button
      type="button"
      role="menuitem"
      onClick={onClick}
      className={cn(
        "focus-ring flex h-10 w-full items-center gap-3 rounded-md px-3 text-left text-sm transition-colors [&>svg]:size-4",
        tone === "danger" ? "text-danger hover:bg-danger-subtle" : "text-fg hover:bg-surface-hover"
      )}
    >
      {icon}
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {badge && <span className="shrink-0 rounded-full bg-surface-hover px-2 py-0.5 text-[11px] text-fg-muted">{badge}</span>}
    </button>
  );
}
