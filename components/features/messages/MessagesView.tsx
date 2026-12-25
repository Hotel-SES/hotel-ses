"use client";

import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, useTransition, type KeyboardEvent as ReactKeyboardEvent, type MouseEvent as ReactMouseEvent, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Ban,
  BellOff,
  BellRing,
  CalendarPlus,
  CircleAlert,
  Clock,
  Check,
  CheckCheck,
  ChevronDown,
  Copy,
  CornerUpLeft,
  EllipsisVertical,
  FileText,
  History,
  ImageIcon,
  LoaderCircle,
  LogOut,
  MessageSquarePlus,
  MessageSquareText,
  Paperclip,
  Pencil,
  Plus,
  RotateCw,
  Search,
  SendHorizontal,
  Smile,
  SmilePlus,
  Trash2,
  UserPlus,
  UsersRound,
  Video,
  X,
} from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { AnchoredPopover } from "@/components/ui/anchored-popover";
import { TabBar } from "@/components/ui/tab-bar";
import { Button } from "@/components/ui/button";
import { ImageViewer } from "@/components/ui/image-viewer";
import { SearchField } from "@/components/features/Forms";
import { useJobs, useServices } from "@/components/app/HotelLists";
import { useActions, useSyncedState } from "@/hooks/useActions";
import { useLiveCounts, useOnline } from "@/components/app/LiveBadges";
import { useRights } from "@/components/app/RightsProvider";
import { can } from "@/lib/permissions";
import { subscribeSignedIn } from "@/utils/supabase/realtime";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { avatarSrc } from "@/lib/avatar";
import { formatDate, formatTime } from "@/lib/datetime";

import {
  ATTACHMENTS_PER_MESSAGE,
  ATTACHMENT_MAX_BYTES,
  MESSAGE_MAX_LENGTH,
  EDIT_WINDOW_MINUTES,
  DELETE_WINDOW_MINUTES,
  canStillEdit,
  canStillDelete,
  type MessageRevision,
  SEARCH_MIN_LENGTH,
  isVoice,
  VOICE_MAX_SECONDS,
  VOICE_MIN_MS,
  snippetParts,
  type MessageHit,
  conversationKindLabel,
  conversationTitle,
  formatBytes,
  isAllowedAttachment,
  isBefore,
  isImage,
  isViewableImage,
  canCreateGroups,
  canManageGroup,
  lastMessagePreview,
  pickLimit,
  type Attachment,
  type ChatPerson,
  type ConversationSummary,
  type GroupRights,
  type Message,
  groupReactions,
  nextReaction,
  meetingDuration,
} from "@/lib/messages";
import { plural } from "@/lib/format";
import { cn } from "@/lib/utils";
import { createClient } from "@/utils/supabase/client";
import { shrinkImage } from "@/lib/image-shrink";
import { addGroupMembers, attachmentLink, deleteMessage, imageLinks, editMessage, findMessages, voiceLink, leaveConversation, loadAroundMessage, loadOlderMessages, loadOneMessage, markConversationRead, messageHistory, myConversations, revisionFileLink, prepareAttachment, reactToMessage, sendMessage, setConversationMuted, type AttachmentInput } from "@/app/message-actions";
import { GroupMembers } from "./GroupMembers";
import { VoicePlayer, VoiceRecorder, type VoiceRecording } from "@/components/ui/voice-note";
import { LinkedText } from "@/components/ui/linked-text";
import { ConversationCall } from "@/components/features/meetings/ConversationCall";
import { PlanMeetingSheet, PlannedMeetingSheet } from "@/components/features/meetings/PlanMeetingSheet";
import { PlanLine } from "./PlanLine";
import { myMeetings, type MeetingListItem } from "@/app/meeting-actions";
import { useCall } from "@/components/features/meetings/CallProvider";
import { JOIN_LOOK } from "@/components/features/meetings/CallParts";
import { meetingOpen, plannedWhen, type CalendarEvent } from "@/lib/events";
import { StartMeetingButton } from "@/components/features/meetings/StartMeetingButton";
import { MeetingLine } from "./MeetingLine";
import { MentionList, type MentionChoice } from "./MentionList";
import { EVERYONE, findMentions, mentionMatches, mentionQuery } from "@/lib/mentions";
import { NewChatPanel, type NewChatStep } from "./NewChatPanel";
import { ICON_BUTTON, Menu, MenuItem, OnlineDot } from "./parts";
import { matchesWords } from "@/lib/search";

export interface Thread {
  conversation: ConversationSummary;
  /** The newest page; `more`: older ones remain, loaded while scrolling up. */
  messages: Message[];
  more: boolean;
  /** With when each one last read the conversation (read receipts, the « nouveaux messages » mark); `stays`: belongs to this automatic group, not a guest. */
  members: (ChatPerson & { is_owner: boolean; last_read_at: string; joined_at: string; stays: boolean })[];
}

type Me = { staffId: number; name: string; username: string | null };

/** Filters above the list. */
type Filter = "all" | "groups" | "meetings";
const FILTERS: { id: Filter; label: string }[] = [
  { id: "all", label: "Toutes" },
  { id: "groups", label: "Groupes" },
  // meetings sit beside the conversations, not in a tab of their own (MeetingsPane)
  { id: "meetings", label: "Réunions" },
];
/** Who is signed in, every sender's username, the directory and what one may do with groups: shared by the list and the open conversation. */
const MessengerContext = createContext<{ me: Me; usernames: Map<number, string | null>; people: ChatPerson[]; groupRights: GroupRights } | null>(null);
const useMessenger = () => {
  const value = useContext(MessengerContext);
  if (!value) throw new Error("useMessenger needs <MessengerShell>");
  return value;
};

/** The conversation open in the address (/messages/<id>), or null. */
const conversationInPath = (pathname: string) => {
  const m = pathname.match(/^\/messages\/(\d+)/);
  return m ? Number(m[1]) : null;
};

/**
 * Messaging, laid out like a messenger inside the app (AppShell keeps its menu and
 * bars; on a phone the tab bar steps aside while a conversation is open). This is the
 * part that stays (the messages layout renders it once): the conversations, with
 * « + » for a conversation, a group or a meeting. The open one is `children` (its own
 * page), the only part that changes from one conversation to the next; on a phone,
 * one screen at a time. Messages arrive live: the database sends each person only the
 * messages of their own conversations.
 */
export function MessengerShell({
  me,
  conversations: initialConversations,
  people,
  departments,
  groupRights,
  children,
}: {
  me: Me;
  conversations: ConversationSummary[];
  people: ChatPerson[];
  /** The services a new group may belong to. */
  departments: { value: string; label: string }[];
  /** Who creates and manages which groups (lib/messages.ts). */
  groupRights: GroupRights;
  /** The open conversation (or the welcome pane). */
  children: ReactNode;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<Filter>("all");
  const [newChat, setNewChat] = useState<NewChatStep | null>(null);
  const [planAny, setPlanAny] = useState(false);
  const activeId = conversationInPath(pathname);
  const [opening, startOpening] = useTransition();
  const [openingId, setOpeningId] = useState<number | null>(null);
  /** Opens a conversation, keeping the current screen until it is ready. */
  const openConversation = (id: number) => {
    setOpeningId(id);
    startOpening(() => router.push(`/messages/${id}`));
  };
  const pendingId = opening ? openingId : null;
  /** Opens a conversation at a found message. */
  const openMessage = (conversationId: number, messageId: number) => {
    setOpeningId(conversationId);
    startOpening(() => router.push(`/messages/${conversationId}?m=${messageId}`));
  };
  // every sender's username, members or not (someone who left still wrote what they wrote)
  const usernames = useMemo(() => new Map(people.map((p) => [p.id, p.username])), [people]);
  const context = useMemo(() => ({ me, usernames, people, groupRights }), [me, usernames, people, groupRights]);

  // Live: my inbox channel says the list changed (LiveBadges); only the list is read again
  const [conversations, setConversations] = useSyncedState(initialConversations);
  const { inbox } = useLiveCounts();
  useEffect(() => {
    if (!inbox) return;
    let stale = false;
    void myConversations().then((res) => !stale && res.success && setConversations(res.data));
    return () => {
      stale = true;
    };
  }, [inbox, setConversations]);

  const shown = useMemo(() => {
    const q = search.trim();
    return conversations.filter((c) => (filter !== "groups" || c.kind === "group") && (!q || matchesWords(conversationTitle(c), q)));
  }, [conversations, search, filter]);

  const found = useMessageSearch(filter === "meetings" ? "" : search);
  const byConversation = useMemo(() => new Map(conversations.map((c) => [c.id, c])), [conversations]);

  const unread = shown.filter((c) => c.unread > 0);
  // while searching, one list; otherwise what is waiting comes first
  const lists =
    found.hits !== null
      ? [{ label: "Discussions", count: undefined, rows: shown }]
      : [
          { label: "Non lues", count: unread.length, rows: unread },
          { label: unread.length ? "Lues" : null, count: undefined, rows: shown.filter((c) => c.unread === 0) },
        ];
  // the same box on every filter, so nothing moves. « Réunions » has no list to search yet:
  // typing there brings back all the discussions, where the results are
  const searchField = (
    <SearchField
      label="Rechercher une discussion ou un message"
      value={search}
      onChange={(value) => {
        setSearch(value);
        if (filter === "meetings" && value.trim()) setFilter("all");
      }}
      placeholder="Rechercher"
      inputClassName="h-10"
    />
  );

  return (
    // on a phone the app's tab bar is under the list (AppShell) and steps aside in a conversation, whose composer then sits on the safe area
    // side by side from xl (1280px): below it the app's menu leaves a conversation too little room, so the list and a conversation take turns as on a phone
    <div className={cn("grid min-h-0 flex-1 grid-cols-1 overflow-hidden bg-bg pt-[var(--safe-top)] xl:grid-cols-[23.25rem_minmax(0,1fr)] md:pt-0", activeId !== null && "pb-[var(--safe-bottom)]")}>
      {planAny && <PlanMeetingSheet conversationId={null} conversations={conversations} event={null} onClose={() => setPlanAny(false)} />}
      <aside className={cn("flex min-h-0 flex-col border-border xl:border-r", activeId !== null && "hidden xl:flex")} aria-label="Discussions">
        {newChat ? (
          <NewChatPanel
            step={newChat}
            onStep={setNewChat}
            onClose={() => setNewChat(null)}
            meId={me.staffId}
            people={people}
            groupRights={groupRights}
            departments={departments}
            onOpened={(conversationId) => {
              setNewChat(null);
              openConversation(conversationId);
            }}
          />
        ) : (
          <>
            {/* phone: the page's title (the app's top bar steps aside); computer: the top bar has it, so the search comes up beside « + » */}
            <div className="flex h-16 shrink-0 items-center gap-2 px-4 md:h-[4.5rem]">
              <h1 className="min-w-0 flex-1 truncate text-lg font-semibold tracking-tight text-fg md:sr-only">Messages</h1>
              <div className="hidden min-w-0 flex-1 md:block">{searchField}</div>
              <NewMenu canGroup={canCreateGroups(groupRights)} onNew={setNewChat} onPlan={() => setPlanAny(true)} />
            </div>
            <div className="px-4 pb-3 md:hidden">{searchField}</div>
            <div className="px-4 pb-1">
              <TabBar label="Discussions affichées" tabs={FILTERS} value={filter} onChange={setFilter} />
            </div>
            {filter === "meetings" ? (
              <MeetingsPane byConversation={byConversation} inbox={inbox} onOpen={openConversation} />
            ) : (
              <ul className="chat-scroll min-h-0 flex-1 overflow-y-auto px-2 pb-2">
                {found.hits === null && shown.length === 0 && (
                  <li className="px-6 py-12 text-center">
                    <MessageSquareText className="mx-auto size-8 text-fg-subtle" aria-hidden />
                    <p className="mt-3 text-sm font-medium text-fg">{search || filter !== "all" ? "Aucune discussion ici" : "Aucune discussion"}</p>
                    {!search && filter === "all" && <p className="mt-1 text-sm text-fg-muted">Écrivez à un collègue avec le bouton « + ».</p>}
                  </li>
                )}
                {lists.map(
                  (list) =>
                    (list.rows.length > 0 || found.hits !== null) && (
                      <li key={list.label ?? "read"}>
                        {list.label && <ListTitle count={list.count}>{list.label}</ListTitle>}
                        {list.rows.length === 0 && <p className="px-2 pb-2 text-sm text-fg-muted">Aucune discussion à ce nom.</p>}
                        <ul>
                          {list.rows.map((c) => (
                            <li key={c.id}>
                              <ConversationRow conversation={c} active={c.id === activeId} opening={c.id === pendingId} onOpen={openConversation} myName={me.name} />
                            </li>
                          ))}
                        </ul>
                      </li>
                    )
                )}
                {found.hits !== null && (
                  <>
                    <li>
                      <ListTitle>Messages</ListTitle>
                    </li>
                    <FoundMessages
                      found={found}
                      meId={me.staffId}
                      titleOf={(hit) => {
                        const c = byConversation.get(hit.conversation_id);
                        return c ? conversationTitle(c) : "Discussion";
                      }}
                      onOpen={(hit) => openMessage(hit.conversation_id, hit.id)}
                    />
                  </>
                )}
              </ul>
            )}
          </>
        )}
      </aside>

      {/* the open conversation: on a phone, in place of the list */}
      <section className={cn("relative min-h-0 flex-col", activeId === null ? "hidden xl:flex" : "flex")} aria-label="Discussion ouverte">
        <MessengerContext.Provider value={context}>{children}</MessengerContext.Provider>
      </section>
    </div>
  );
}

/**
 * « + » above the list: a conversation, a group (for whoever manages groups), and
 * a planned meeting (« Bientôt »). A meeting now starts from a conversation's camera.
 */
function NewMenu({ canGroup, onNew, onPlan }: { canGroup: boolean; onNew: (step: NewChatStep) => void; onPlan: () => void }) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const close = () => setOpen(false);
  return (
    <>
      <Button ref={anchor} variant="primary" size="icon" onClick={() => setOpen(true)} aria-label="Nouveau" title="Nouveau" aria-haspopup="menu" aria-expanded={open}>
        <Plus className="size-5" aria-hidden />
      </Button>
      <Menu open={open} onClose={close} anchorRef={anchor} label="Nouveau">
        <MenuItem icon={<MessageSquarePlus />} label="Nouvelle discussion" onClick={() => (close(), onNew("start"))} />
        {canGroup && <MenuItem icon={<UsersRound />} label="Nouveau groupe" onClick={() => (close(), onNew("group"))} />}
        <span className="my-1 block h-px bg-border" aria-hidden />
        <MenuItem icon={<CalendarPlus />} label="Planifier une réunion" onClick={() => (close(), onPlan())} />
      </Menu>
    </>
  );
}

/**
 * « Réunions », a filter of the list: meetings going on, those planned (next 60 days),
 * those held (last 30 days), each in its conversation. Read when shown and when the inbox
 * says something changed.
 */
/** « 13:09 » today, else « Hier · 13:09 », « 05/12 · 13:09 ». */
const pastDay = (at: string) => {
  const day = shortWhen(at);
  return day.includes(":") ? day : `${day} · ${formatTime(at)}`;
};

function MeetingsPane({ byConversation, inbox, onOpen }: { byConversation: Map<number, ConversationSummary>; inbox: number; onOpen: (id: number) => void }) {
  const { prepare, call } = useCall();
  const [items, setItems] = useState<MeetingListItem[] | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let stale = false;
    void myMeetings().then((res) => {
      if (stale) return;
      if (res.success) setItems(res.data);
      else setError(res.error);
    });
    return () => {
      stale = true;
    };
  }, [inbox]);

  const shown = (items ?? []).filter((m) => byConversation.has(m.conversationId));
  const sections: { label: string; rows: MeetingListItem[] }[] = [
    { label: "En cours", rows: shown.filter((m) => m.state === "live") },
    { label: "À venir", rows: shown.filter((m) => m.state === "upcoming") },
    { label: "Passées", rows: shown.filter((m) => m.state === "past") },
  ];
  const hint = <p className="px-3 pb-4 pt-2 text-xs text-fg-muted">Pour en planifier une, ouvrez une discussion ou un groupe : ⋮ › Planifier une réunion. La caméra en haut en démarre une tout de suite.</p>;

  if (items === null && !error) {
    return (
      <div className="flex flex-1 items-center justify-center text-fg-muted" role="status">
        <LoaderCircle className="size-5 animate-spin" aria-hidden />
        <span className="sr-only">Chargement…</span>
      </div>
    );
  }
  if (error) return <p className="px-6 py-12 text-center text-sm text-danger">{error}</p>;
  if (shown.length === 0) {
    return (
      <div className="chat-scroll flex min-h-0 flex-1 flex-col items-center overflow-y-auto px-6 pb-6 pt-12 text-center">
        <span className="grid size-16 place-items-center rounded-full bg-surface-hover text-fg-muted [&>svg]:size-7">
          <Video aria-hidden />
        </span>
        <p className="mt-4 text-base font-medium text-fg">Aucune réunion</p>
        <p className="mt-1 max-w-72 text-sm text-fg-muted">Pour en planifier une, ouvrez une discussion ou un groupe : ⋮ › Planifier une réunion. La caméra en haut en démarre une tout de suite.</p>
      </div>
    );
  }
  return (
    <ul className="chat-scroll min-h-0 flex-1 overflow-y-auto px-2 pb-2">
      {sections.map(
        (section) =>
          section.rows.length > 0 && (
            <li key={section.label}>
              <ListTitle count={section.rows.length}>{section.label}</ListTitle>
              <ul>
                {section.rows.map((m) => {
                  const c = byConversation.get(m.conversationId)!;
                  const open = m.state === "live" || (m.state === "upcoming" && m.end !== null && meetingOpen({ starts_at: m.start, ends_at: m.end }));
                  const join = open && call?.conversationId !== m.conversationId;
                  const when =
                    m.state === "live"
                      ? `En cours depuis ${formatTime(m.start)}`
                      : m.state === "upcoming" && m.end
                        ? plannedWhen({ starts_at: m.start, ends_at: m.end })
                        : `${pastDay(m.start)}${m.end ? ` · ${meetingDuration(m.start, m.end)}` : ""} · ${m.people > 1 ? `${m.people} personnes` : "sans réponse"}`;
                  return (
                    <li key={m.key} className="flex items-center gap-1 rounded-xl pr-2 transition-colors hover:bg-surface-hover/60">
                      <button type="button" onClick={() => onOpen(m.conversationId)} className="focus-ring flex h-[4.5rem] min-w-0 flex-1 items-center gap-3 rounded-xl px-2 text-left">
                        <ConversationAvatar conversation={c} size="lg" />
                        <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                          <span className="truncate text-sm font-medium text-fg">{m.title ?? conversationTitle(c)}</span>
                          <span className={cn("truncate text-sm", m.state === "live" ? "font-medium text-success" : "text-fg-muted")}>
                            {m.title ? `${conversationTitle(c)} · ` : ""}
                            {when}
                          </span>
                        </span>
                      </button>
                      {join && (
                        <Button
                          size="sm"
                          onClick={() => {
                            prepare({ meetingId: m.meetingId, conversationId: m.conversationId, plan: m.plan ?? undefined });
                            onOpen(m.conversationId);
                          }}
                          className={cn(JOIN_LOOK, "shrink-0 rounded-full")}
                        >
                          Rejoindre
                        </Button>
                      )}
                    </li>
                  );
                })}
              </ul>
            </li>
          )
      )}
      <li>{hint}</li>
    </ul>
  );
}

function ConversationRow({
  conversation: c,
  active,
  opening,
  onOpen,
  myName,
}: {
  conversation: ConversationSummary;
  active: boolean;
  /** This conversation is on its way. */
  opening: boolean;
  onOpen: (id: number) => void;
  myName: string;
}) {
  const unread = c.unread > 0;
  return (
    <Link
      href={`/messages/${c.id}`}
      onClick={(e) => {
        // a plain click opens it here, keeping the screen until it is ready; ctrl/middle click opens a tab
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
        e.preventDefault();
        if (!active) onOpen(c.id);
      }}
      aria-current={active ? "page" : undefined}
      aria-busy={opening || undefined}
      className={cn("focus-ring flex h-[4.5rem] items-center gap-3 rounded-xl px-2 transition-colors", active || opening ? "bg-surface-hover" : "hover:bg-surface-hover/60")}
    >
      <span className="relative grid shrink-0">
        <ConversationAvatar conversation={c} size="lg" />
        {opening && (
          <span className="absolute inset-0 grid place-items-center rounded-full bg-surface/70">
            <LoaderCircle className="size-5 animate-spin text-fg" aria-hidden />
            <span className="sr-only">Ouverture…</span>
          </span>
        )}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
        <span className="flex items-baseline gap-2">
          <span className={cn("min-w-0 flex-1 truncate text-sm text-fg", unread ? "font-bold" : "font-medium")}>{conversationTitle(c)}</span>
          <span className={cn("shrink-0 text-xs tabular-nums", unread && !c.muted ? "font-medium text-fg" : "text-fg-muted")}>{shortWhen(c.last_message_at)}</span>
        </span>
        <span className="flex items-center gap-2">
          <span className={cn("min-w-0 flex-1 truncate text-sm", unread ? "text-fg" : "text-fg-muted")}>{lastMessagePreview(c, myName)}</span>
          {c.muted && <BellOff className="size-3.5 shrink-0 text-fg-subtle" aria-label="En sourdine" />}
          {unread && (
            <span className={cn("grid h-5 min-w-5 shrink-0 place-items-center rounded-full px-1.5 text-xs font-semibold tabular-nums", c.muted ? "bg-surface-hover text-fg-muted" : "bg-danger-solid text-white")}>
              {c.unread > 99 ? "99+" : c.unread}
              <span className="sr-only"> non lus</span>
            </span>
          )}
        </span>
      </span>
    </Link>
  );
}

/** « Non lues (2) »: the title of a part of the list. */
function ListTitle({ count, children }: { count?: number; children: ReactNode }) {
  return (
    <h2 className="px-2 pb-1 pt-4 text-base font-semibold tracking-tight">
      {children} {count !== undefined && <span className="font-normal tabular-nums text-fg-muted">({count})</span>}
    </h2>
  );
}

/**
 * Messages found by their words (search_messages: only what I may read), asked once
 * typing pauses. `hits` is null while there is nothing to search.
 */
function useMessageSearch(query: string, conversationId?: number) {
  const q = query.trim();
  const active = q.length >= SEARCH_MIN_LENGTH;
  const [result, setResult] = useState<{ q: string; hits: MessageHit[]; failed: boolean } | null>(null);
  useEffect(() => {
    if (!active) return;
    let stale = false;
    const wait = setTimeout(() => {
      void findMessages(q, conversationId)
        .then((res) => !stale && setResult({ q, hits: res.success ? res.data : [], failed: !res.success }))
        .catch(() => !stale && setResult({ q, hits: [], failed: true }));
    }, 250);
    return () => {
      stale = true;
      clearTimeout(wait);
    };
  }, [q, active, conversationId]);
  if (!active) return { hits: null, loading: false, failed: false };
  // the previous answer stays on screen while the next one comes
  return { hits: result?.hits ?? [], loading: result?.q !== q, failed: result?.q === q && result.failed };
}

/** The found messages, newest first: where (or who), when, and the passage with the words marked. */
function FoundMessages({ found, meId, titleOf, onOpen }: { found: ReturnType<typeof useMessageSearch>; meId: number; titleOf?: (hit: MessageHit) => string; onOpen: (hit: MessageHit) => void }) {
  const hits = found.hits ?? [];
  if (found.failed) return <li className="px-3 py-2 text-sm text-danger">La recherche n’a pas abouti. Réessayez.</li>;
  if (hits.length === 0)
    return (
      <li className="flex items-center gap-2 px-3 py-2 text-sm text-fg-muted">
        {found.loading ? (
          <>
            <LoaderCircle className="size-4 animate-spin" aria-hidden /> Recherche…
          </>
        ) : (
          "Aucun message avec ces mots."
        )}
      </li>
    );
  return (
    <>
      {hits.map((hit) => {
        const sender = hit.sender_staff_id === meId ? "Vous" : hit.sender_name;
        return (
          <li key={hit.id}>
            <button type="button" onClick={() => onOpen(hit)} className={cn("focus-ring flex w-full flex-col gap-0.5 rounded-xl px-3 py-2.5 text-left transition-colors hover:bg-surface-hover", found.loading && "opacity-60")}>
              <span className="flex items-baseline gap-2">
                <span className="min-w-0 flex-1 truncate text-sm font-medium text-fg">{titleOf ? titleOf(hit) : sender}</span>
                <span className="shrink-0 text-xs tabular-nums text-fg-muted">{shortWhen(hit.created_at)}</span>
              </span>
              <span className="line-clamp-2 text-sm leading-snug text-fg-secondary">
                {titleOf && <span className="text-fg-muted">{sender} : </span>}
                {snippetParts(hit.snippet).map((p, i) =>
                  p.hit ? (
                    <mark key={i} className="rounded-sm bg-brand-subtle px-0.5 font-medium text-fg">
                      {p.text}
                    </mark>
                  ) : (
                    <span key={i}>{p.text}</span>
                  )
                )}
              </span>
            </button>
          </li>
        );
      })}
    </>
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
  const online = useOnline();
  if (conversation.kind === "direct") {
    const here = conversation.other_staff_id !== null && online.has(conversation.other_staff_id);
    return (
      // a box of its own (grid), so the dot sits on the avatar wherever it is placed
      <span className="relative grid shrink-0">
        <Avatar src={avatarSrc({ username: conversation.other_username })} name={conversationTitle(conversation)} size="md" className={box} />
        {here && <OnlineDot />}
      </span>
    );
  }
  return (
    <span className={cn("grid shrink-0 place-items-center rounded-full bg-surface-hover text-fg-muted [&>svg]:size-5", box)} aria-hidden>
      <UsersRound />
    </span>
  );
}

/** « écrit… » (a direct conversation), « Amira écrit… », « Amira et Sami écrivent… », « 3 personnes écrivent… ». */
function typingLine(thread: Thread, typing: readonly number[]): string | null {
  const names = thread.members.filter((m) => typing.includes(m.id)).map((m) => m.full_name.split(" ")[0]);
  if (!names.length) return null;
  if (thread.conversation.kind === "direct") return "écrit…";
  if (names.length === 1) return `${names[0]} écrit…`;
  return names.length === 2 ? `${names[0]} et ${names[1]} écrivent…` : `${names.length} personnes écrivent…`;
}

/** The line under a conversation's name: a person's job and service, or how many a group has. */
function headerLine({ conversation, members }: Thread, me: Me, jobLabel: (code: string) => string, serviceName: (code: string) => string): string {
  if (conversation.kind === "group") return plural(members.length, "membre");
  const other = members.find((m) => m.id !== me.staffId);
  return other ? `${jobLabel(other.role)} · ${serviceName(other.department)}` : conversationKindLabel(conversation, serviceName);
}

/* ───────────── the open conversation ───────────── */

/**
 * The « I have this conversation open » writes, one after the other in the order
 * they were made: a « clear » from closing a view must never land after the « mark »
 * of the view that replaced it. A Supabase query only runs once awaited, so each one
 * is; a failure is only logged (at worst a phone alert arrives while it is open).
 */
let viewingQueue: Promise<void> = Promise.resolve();
function recordViewing(query: () => PromiseLike<{ error: { message: string } | null }>) {
  viewingQueue = viewingQueue
    .then(async () => {
      const { error } = await query();
      if (error) console.error("Could not record the open conversation:", error.message);
    })
    // offline or a dropped request: the queue carries on with the next write
    .catch((err) => console.error("Could not record the open conversation:", err));
}

/** The open conversation (the page /messages/<id>, inside the shell). */
export function ThreadView({ thread }: { thread: Thread }) {
  const { me, usernames, people, groupRights } = useMessenger();
  return <ThreadPane key={thread.conversation.id} me={me} thread={thread} usernames={usernames} people={people} groupRights={groupRights} />;
}

/** No conversation open (/messages): an invitation, on a computer only. */
export function NoConversation() {
  return (
    <div className="grid flex-1 place-items-center p-6">
      <div className="max-w-md text-center">
        <span className="mx-auto grid size-20 place-items-center rounded-full bg-surface-hover text-fg-muted [&>svg]:size-9">
          <MessageSquareText aria-hidden />
        </span>
        <p className="mt-6 text-2xl font-light text-fg">Messagerie de l’hôtel</p>
        <p className="mt-3 text-sm text-fg-muted">Écrivez à un collègue, à un groupe ou à tout un service. Seuls les membres d’une discussion la lisent ; l’administrateur peut aussi lire les groupes.</p>
      </div>
    </div>
  );
}

/**
 * Links to draw the thread's pictures (app/message-actions.ts imageLinks), asked for
 * the ones not asked yet, as messages arrive. A link lasts an hour: a picture that
 * stops loading asks once for a fresh one (`broken`), then shows as a file.
 */
/** A picture in a bubble: one fixed box (cropped to fill), so the thread never jumps
 *  while pictures load; the whole picture is in the open view. */
const IMAGE_BOX = "h-56 w-[min(16rem,65vw)] rounded-md";

function useImageLinks(messages: Message[]) {
  const [urls, setUrls] = useState<Record<number, string>>({});
  const [gaveUp, setGaveUp] = useState<ReadonlySet<number>>(new Set());
  const asked = useRef(new Set<number>());
  const retried = useRef(new Set<number>());
  const wanted = messages
    .flatMap((m) => (m.deleted_at ? [] : m.attachments.filter((a) => isViewableImage(a.mime_type)).map((a) => a.id)))
    .join(",");

  const fetchLinks = useCallback((ids: number[]) => {
    ids.forEach((id) => asked.current.add(id));
    void imageLinks(ids)
      .then((res) => {
        if (res.success) setUrls((u) => ({ ...u, ...res.data.urls }));
        else ids.forEach((id) => asked.current.delete(id)); // asked again with the next message
      })
      .catch(() => ids.forEach((id) => asked.current.delete(id)));
  }, []);

  useEffect(() => {
    const missing = wanted ? wanted.split(",").map(Number).filter((id) => !asked.current.has(id)) : [];
    if (missing.length) fetchLinks(missing);
  }, [wanted, fetchLinks]);

  const broken = useCallback(
    (id: number) => {
      if (retried.current.has(id)) {
        setGaveUp((s) => new Set(s).add(id));
        return;
      }
      retried.current.add(id);
      setUrls(({ [id]: _expired, ...rest }) => rest);
      fetchLinks([id]);
    },
    [fetchLinks]
  );

  return { urls, gaveUp, broken };
}

function ThreadPane({ me, thread, usernames, people, groupRights }: { me: Me; thread: Thread; usernames: Map<number, string | null>; people: ChatPerson[]; groupRights: GroupRights }) {
  const jobs = useJobs();
  const services = useServices();
  const router = useRouter();
  const { run, flash, isPending } = useActions();
  const { conversation } = thread;
  // a found message to show (?m=, from the list's search, or the search in this conversation)
  const fromUrl = Number(useSearchParams().get("m")) || null;
  const [focus, setFocus] = useState<{ id: number; n: number } | null>(fromUrl ? { id: fromUrl, n: 0 } : null);
  const [urlSeen, setUrlSeen] = useState(fromUrl);
  if (fromUrl !== urlSeen) {
    setUrlSeen(fromUrl);
    if (fromUrl) setFocus({ id: fromUrl, n: (focus?.n ?? 0) + 1 });
  }
  const older = useThreadMessages(conversation.id, thread.messages, thread.more, focus?.id ?? null, me.staffId);
  const typingNow = typingLine(thread, older.typing);
  const online = useOnline();
  const otherOnline = conversation.kind === "direct" && conversation.other_staff_id !== null && online.has(conversation.other_staff_id);
  const messages = older.all;
  const incoming = messages.reduce((n, m) => (m.sender_staff_id !== me.staffId ? n + 1 : n), 0);
  const canSeeHistory = can(useRights(), "messages.history");
  // the admin reading a group they are not in: no writing, reacting or read marks
  const reading = !conversation.is_member;
  // « Annonces »: everyone reads and reacts, the direction, HR and the chefs write
  const silent = !reading && !conversation.can_write;
  const [text, setText] = useState("");
  const [caret, setCaret] = useState(0);
  const mentionListId = useId();
  /** The choice reached with the arrows; null: the first person, never « @tous » by default. */
  const [mentionActive, setMentionActive] = useState<number | null>(null);
  /** Where the @ whose list was closed (Escape) is. */
  const [mentionClosed, setMentionClosed] = useState<number | null>(null);
  const [replyTo, setReplyTo] = useState<Message | null>(null);
  const [editing, setEditing] = useState<Message | null>(null);
  const [files, setFiles] = useState<File[]>([]);
  // what I sent and the server has not shown yet, shown at once as « Envoi… »
  const [outbox, setOutbox] = useState<Outgoing[]>([]);
  const outboxRef = useRef(outbox);
  outboxRef.current = outbox;
  // changes shown before the server confirms them, undone if it refuses
  const [edits, setEdits] = useState<ReadonlyMap<number, string>>(new Map());
  const [removed, setRemoved] = useState<ReadonlySet<number>>(new Set());
  // my reaction per message, shown before the server confirms it (null: taken back)
  const [reacted, setReacted] = useState<ReadonlyMap<number, string | null>>(new Map());
  const [mutedNow, setMutedNow] = useState(conversation.muted);
  const [leaving, setLeaving] = useState(false);
  const bottom = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  // the server's messages, with my unconfirmed edits, deletions and reactions on top
  const shown = useMemo(
    () =>
      messages
        .map((m) =>
          removed.has(m.id) && !m.deleted_at ? { ...m, deleted_at: new Date(0).toISOString() } : edits.has(m.id) && m.body !== edits.get(m.id) ? { ...m, body: edits.get(m.id)!, edited_at: m.edited_at ?? new Date(0).toISOString() } : m
        )
        .map((m) => {
          if (!reacted.has(m.id)) return m;
          const mineNow = reacted.get(m.id) ?? null;
          const others = m.reactions.filter((r) => r.staff_id !== me.staffId);
          return { ...m, reactions: mineNow ? [...others, { staff_id: me.staffId, emoji: mineNow }] : others };
        }),
    [messages, edits, removed, reacted, me.staffId]
  );
  const byId = useMemo(() => new Map(shown.map((m) => [m.id, m])), [shown]);
  const images = useImageLinks(shown);

  // once the server shows them, the sent messages leave the outbox and the overrides go
  useEffect(() => {
    const ids = new Set(messages.map((m) => m.id));
    setOutbox((o) => (o.some((e) => e.sentId && ids.has(e.sentId)) ? o.filter((e) => !(e.sentId && ids.has(e.sentId))) : o));
    setEdits((m) => (m.size ? new Map([...m].filter(([id, body]) => messages.find((x) => x.id === id)?.body !== body)) : m));
    setRemoved((r) => (r.size ? new Set([...r].filter((id) => !messages.find((x) => x.id === id)?.deleted_at)) : r));
    setReacted((m) =>
      m.size ? new Map([...m].filter(([id, emoji]) => (messages.find((x) => x.id === id)?.reactions.find((r) => r.staff_id === me.staffId)?.emoji ?? null) !== emoji)) : m
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages]);
  useEffect(() => setMutedNow(conversation.muted), [conversation.muted]);
  const lastId = messages.at(-1)?.id ?? 0;
  const isGroup = conversation.kind === "group";
  const [membersOpen, setMembersOpen] = useState<false | "members" | "rename">(false);
  // « Planifier une réunion » (new), or a planned one opened from its line
  const [planning, setPlanning] = useState<CalendarEvent | "new" | null>(null);
  const somethingToSend = Boolean(text.trim()) || files.length > 0;
  const outboxSize = outbox.length;

  // Read receipts: who else has read up to a message. A read mark starts at the moment
  // one joins, so only someone who has opened the conversation since joining counts.
  // read marks as they come in live, over the ones the page was loaded with
  const others = useMemo(
    () =>
      thread.members
        .filter((m) => m.id !== me.staffId)
        .map((m) => {
          const live = older.reads.get(m.id);
          return live && Date.parse(live) > Date.parse(m.last_read_at) ? { ...m, last_read_at: live } : m;
        }),
    [thread.members, me.staffId, older.reads]
  );
  const readersOf = (message: Message) =>
    others.filter((m) => Date.parse(m.last_read_at) > Date.parse(m.joined_at) + 1000 && m.last_read_at >= message.created_at);

  // « N nouveaux messages »: where I had stopped when I opened the conversation (kept until I leave it)
  const [readMark] = useState(() => thread.members.find((m) => m.id === me.staffId)?.last_read_at ?? null);
  const firstNewIndex = readMark ? shown.findIndex((m) => m.created_at > readMark && m.sender_staff_id !== me.staffId) : -1;
  const newCount = firstNewIndex < 0 ? 0 : shown.slice(firstNewIndex).filter((m) => m.sender_staff_id !== me.staffId).length;
  const newMark = useRef<HTMLParagraphElement>(null);
  const opened = useRef(false);

  // the found message, in the middle of the screen and lit for a moment
  const [lit, setLit] = useState<number | null>(null);
  const shownFocus = useRef<typeof focus>(null);
  useEffect(() => {
    if (!focus || shownFocus.current === focus) return;
    const el = older.scroller.current?.querySelector(`[data-message-id="${focus.id}"]`);
    if (!el) return;
    shownFocus.current = focus;
    el.scrollIntoView({ block: "center" });
    setLit(focus.id);
  }, [focus, shown, older.scroller]);
  useEffect(() => {
    if (lit === null) return;
    const off = setTimeout(() => setLit(null), 2500);
    return () => clearTimeout(off);
  }, [lit]);
  useEffect(() => {
    if (older.missing) flash("danger", older.missing);
  }, [older.missing, flash]);

  // in-conversation search (the magnifier)
  const [searchOpen, setSearchOpen] = useState(false);
  const [threadQuery, setThreadQuery] = useState("");
  const [picked, setPicked] = useState(false);
  const inThread = useMessageSearch(searchOpen ? threadQuery : "", conversation.id);
  const closeSearch = () => {
    setSearchOpen(false);
    setThreadQuery("");
  };

  // Newest message in view (mine too, the moment I send it), and the conversation
  // marked read, each time one arrives.
  useEffect(() => {
    bottom.current?.scrollIntoView({ block: "end" });
  }, [outboxSize]);
  useEffect(() => {
    // on opening: the found message (its own effect shows it), else the first new one, else the bottom
    if (!opened.current && focus) opened.current = true;
    else if (!opened.current && newMark.current) newMark.current.scrollIntoView({ block: "start" });
    else bottom.current?.scrollIntoView({ block: "end" });
    opened.current = true;
    if (!reading && (conversation.unread > 0 || lastId)) void markConversationRead(conversation.id).then(() => conversation.unread > 0 && router.refresh());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lastId, conversation.id]);

  // While this conversation is on screen, the database knows it (renewed every 30 s,
  // valid 45 s): a new message here sends me no phone alert. Hidden or closed, it goes.
  useEffect(() => {
    if (reading) return;
    const supabase = createClient();
    const id = conversation.id;
    const clear = () => recordViewing(() => supabase.from("conversation_viewers").delete().eq("conversation_id", id));
    const mark = () => {
      if (document.visibilityState === "visible") {
        recordViewing(() => supabase.from("conversation_viewers").upsert({ conversation_id: id, until: new Date(Date.now() + 45_000).toISOString() }, { onConflict: "conversation_id,staff_id" }));
      } else clear();
    };
    mark();
    const timer = window.setInterval(() => document.visibilityState === "visible" && mark(), 30_000);
    document.addEventListener("visibilitychange", mark);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", mark);
      clear();
    };
  }, [conversation.id, reading]);

  const refusal = (file: File) =>
    !isAllowedAttachment(file.type) ? `${file.name} : ce type de fichier n’est pas accepté.` : `${file.name} dépasse ${Math.round(pickLimit(file.type) / 1024 / 1024)} Mo.`;
  // a picture may be heavier: it is made lighter before it is sent
  const acceptable = (f: File) => isAllowedAttachment(f.type) && f.size <= pickLimit(f.type);
  const pick = (list: FileList | null) => {
    const picked = [...(list ?? [])];
    const refused = picked.find((f) => !acceptable(f));
    if (refused) flash("danger", refusal(refused));
    setFiles((prev) => [...prev, ...picked.filter(acceptable)].slice(0, ATTACHMENTS_PER_MESSAGE));
    if (fileInput.current) fileInput.current.value = "";
  };

  /** Writes something at the cursor, or over the text from `from` up to it. */
  const insert = (added: string, from?: number) => {
    const el = input.current;
    const start = from ?? el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    setText((t) => (t.slice(0, start) + added + t.slice(end)).slice(0, MESSAGE_MAX_LENGTH));
    setCaret(start + added.length);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + added.length, start + added.length);
    });
  };

  // an @ being typed in a group: whom it may tag
  const typed = isGroup && !reading ? mentionQuery(text, caret) : null;
  const choices: MentionChoice[] =
    typed && typed.start !== mentionClosed
      ? [
          ...(canManageGroup(groupRights, conversation.department) && mentionMatches(EVERYONE, typed.query) ? [{ key: "all", name: EVERYONE, detail: "Tout le groupe", person: null }] : []),
          ...thread.members
            .filter((m) => m.id !== me.staffId && mentionMatches(m.full_name, typed.query))
            .sort((a, b) => a.full_name.localeCompare(b.full_name, "fr"))
            .map((m) => ({ key: String(m.id), name: m.full_name, detail: `${jobs.label(m.role)} · ${services.name(m.department)}`, person: { id: m.id, username: m.username } })),
        ]
      : [];
  const activeChoice = Math.min(mentionActive ?? Math.max(0, choices.findIndex((c) => c.person)), choices.length - 1);
  const pickMention = (choice: MentionChoice) => {
    insert(`@${choice.name} `, typed!.start);
    setMentionActive(null);
  };
  const onMentionKey = (e: ReactKeyboardEvent) => {
    if (!choices.length || e.nativeEvent.isComposing) return false;
    if (e.key === "ArrowDown" || e.key === "ArrowUp") setMentionActive((activeChoice + (e.key === "ArrowDown" ? 1 : choices.length - 1)) % choices.length);
    else if ((e.key === "Enter" && !e.shiftKey) || e.key === "Tab") pickMention(choices[activeChoice]);
    else if (e.key === "Escape") setMentionClosed(typed!.start);
    else return false;
    e.preventDefault();
    return true;
  };

  /** The names a message tags, as written in it. */
  const mentionNames = useMemo(() => {
    const names = new Map([...people, ...thread.members].map((p) => [p.id, p.full_name]));
    return (ids: readonly number[], everyone: boolean) => [...ids.flatMap((id) => names.get(id) ?? []), ...(everyone ? [EVERYONE] : [])];
  }, [people, thread.members]);
  const namesIn = (body: string) => {
    if (!isGroup) return [];
    const found = findMentions(body, thread.members.filter((m) => m.id !== me.staffId));
    return mentionNames(found.ids, found.everyone && canManageGroup(groupRights, conversation.department));
  };

  const patchOutgoing = (key: string, change: (e: Outgoing) => Partial<Outgoing>) => setOutbox((o) => o.map((e) => (e.key === key ? { ...e, ...change(e) } : e)));
  const setFileState = (key: string, index: number, file: Partial<OutgoingFile>) =>
    patchOutgoing(key, (e) => ({ files: e.files.map((f, i) => (i === index ? { ...f, ...file } : f)) }));

  /**
   * Uploads the files of an outgoing message (each straight to storage with a
   * short-lived link; one already sent is not sent again on a retry), then the
   * message. Its bubble shows each step; a failure stays on it, with « Réessayer ».
   */
  const deliver = async (key: string) => {
    const entry = outboxRef.current.find((e) => e.key === key);
    if (!entry) return;
    patchOutgoing(key, () => ({ state: "sending", error: undefined }));
    if (!navigator.onLine) return patchOutgoing(key, () => ({ state: "failed", error: "Pas de connexion." }));
    try {
      const attachments: AttachmentInput[] = [];
      const supabase = createClient();
      for (const [i, f] of entry.files.entries()) {
        if (f.uploaded) {
          attachments.push(f.uploaded);
          continue;
        }
        setFileState(key, i, { state: "uploading" });
        // a picture goes lighter (lib/image-shrink.ts); other files as they are
        const file = await shrinkImage(f.file);
        if (file.size > ATTACHMENT_MAX_BYTES) {
          setFileState(key, i, { state: "failed" });
          throw new Error(`${f.file.name} dépasse 10 Mo.`);
        }
        const ticket = await prepareAttachment(conversation.id, { name: file.name, mimeType: file.type, size: file.size });
        if (!ticket.success) {
          setFileState(key, i, { state: "failed" });
          throw new Error(ticket.error || `Impossible d’envoyer ${f.file.name}.`);
        }
        const { error } = await supabase.storage.from("messages").uploadToSignedUrl(ticket.data.path, ticket.data.token, file, { contentType: file.type });
        if (error) {
          setFileState(key, i, { state: "failed" });
          throw new Error(`Impossible d’envoyer ${f.file.name}.`);
        }
        const uploaded = { path: ticket.data.path, name: ticket.data.name, mimeType: file.type, size: file.size, ...(f.voice && { durationMs: f.voice.durationMs, waveform: f.voice.waveform }) };
        setFileState(key, i, { state: "sent", uploaded });
        attachments.push(uploaded);
      }
      const res = await sendMessage(conversation.id, { body: entry.body, replyToId: entry.replyToId, attachments });
      if (!res.success) throw new Error(res.error || "Impossible d’envoyer le message.");
      patchOutgoing(key, () => ({ sentId: res.data.id }));
      router.refresh();
    } catch (err) {
      patchOutgoing(key, () => ({ state: "failed", error: err instanceof Error && err.message ? err.message : "Impossible d’envoyer le message." }));
    }
  };

  const submit = async () => {
    const body = text.trim();
    if (!body && files.length === 0) return;
    if (editing) {
      // the new text shows at once; the old one comes back if the server refuses
      const target = editing;
      setEdits((m) => new Map(m).set(target.id, body));
      setText("");
      setEditing(null);
      input.current?.focus();
      const res = await editMessage(target.id, body).catch(() => null);
      if (res?.success) router.refresh();
      else {
        setEdits((m) => new Map([...m].filter(([id]) => id !== target.id)));
        flash("danger", res?.error || "Impossible de modifier le message.");
      }
      return;
    }
    // the message shows at once as « Envoi… »; the composer is free for the next one
    const key = `out-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const entry: Outgoing = { key, body, replyToId: replyTo?.id ?? null, files: files.map((file) => ({ file, state: "waiting" })), state: "sending" };
    outboxRef.current = [...outboxRef.current, entry];
    setOutbox(outboxRef.current);
    setText("");
    setFiles([]);
    setReplyTo(null);
    input.current?.focus();
    await deliver(key);
  };

  /** A recorded voice message leaves at once, as its own message (the text being typed stays). */
  const sendVoice = async ({ file, durationMs, waveform }: VoiceRecording) => {
    const key = `out-${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const entry: Outgoing = { key, body: "", replyToId: replyTo?.id ?? null, files: [{ file, state: "waiting", voice: { durationMs, waveform } }], state: "sending" };
    outboxRef.current = [...outboxRef.current, entry];
    setOutbox(outboxRef.current);
    setReplyTo(null);
    await deliver(key);
  };

  const discard = (key: string) => setOutbox((o) => o.filter((e) => e.key !== key));

  const openAttachment = (attachment: Attachment) =>
    run(async () => {
      const res = await attachmentLink(attachment.id);
      if (res.success) window.open(res.data.url, "_blank", "noopener");
      else flash("danger", res.error || "Impossible d’ouvrir le fichier.");
    });

  // who reacted, by name: the members of the conversation (someone who left: « Ancien membre »)
  const nameOf = useMemo(() => {
    const names = new Map(thread.members.map((m) => [m.id, m.full_name]));
    return (staffId: number) => (staffId === me.staffId ? "Vous" : names.get(staffId) ?? "Ancien membre");
  }, [thread.members, me.staffId]);

  /** Picks a reaction: the same emoji again takes mine back. Shown at once, undone if refused. */
  const react = async (message: Message, picked: string) => {
    const current = message.reactions.find((r) => r.staff_id === me.staffId)?.emoji ?? null;
    const next = nextReaction(current, picked);
    setReacted((m) => new Map(m).set(message.id, next));
    const res = await reactToMessage(message.id, next).catch(() => null);
    if (res?.success) router.refresh();
    else {
      setReacted((m) => new Map([...m].filter(([id]) => id !== message.id)));
      flash("danger", res?.error || "Impossible de réagir à ce message.");
    }
  };

  const remove = async (message: Message) => {
    setRemoved((r) => new Set(r).add(message.id));
    const res = await deleteMessage(message.id).catch(() => null);
    if (res?.success) router.refresh();
    else {
      setRemoved((r) => new Set([...r].filter((id) => id !== message.id)));
      flash("danger", res?.error || "Impossible de supprimer le message.");
    }
  };

  const toggleMute = async () => {
    const next = !mutedNow;
    setMutedNow(next);
    const res = await setConversationMuted(conversation.id, next).catch(() => null);
    if (res?.success) {
      flash("success", next ? "Discussion en sourdine : pas d’alerte sur le téléphone." : "Alertes réactivées pour cette discussion.");
      router.refresh();
    } else {
      setMutedNow(!next);
      flash("danger", res?.error || "Impossible de changer le réglage.");
    }
  };

  const leave = async () => {
    setLeaving(true);
    const res = await leaveConversation(conversation.id).catch(() => null);
    if (res?.success) {
      flash("success", `Vous avez quitté « ${conversationTitle(conversation)} ».`);
      router.push("/messages");
    } else {
      setLeaving(false);
      flash("danger", res?.error || "Impossible de quitter la discussion.");
    }
  };

  const join = () =>
    run(async () => {
      const res = await addGroupMembers(conversation.id, [me.staffId]);
      if (!res.success) return flash("danger", res.error || "Impossible de vous ajouter au groupe.");
      flash("success", `Vous êtes maintenant membre de « ${conversationTitle(conversation)} ».`);
      router.refresh();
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
      <header className="flex h-16 shrink-0 items-center gap-2 border-b border-border px-2 md:h-[4.5rem] md:gap-3 md:px-4">
        <Link href="/messages" aria-label="Retour aux discussions" className={cn(ICON_BUTTON, "xl:hidden")}>
          <ArrowLeft aria-hidden />
        </Link>
        <ConversationAvatar conversation={conversation} size="md" />
        <div className="min-w-0 flex-1">
          <h2 className="truncate text-base font-semibold leading-tight tracking-tight text-fg">{conversationTitle(conversation)}</h2>
          {typingNow ? (
            <p className="truncate text-sm leading-tight text-brand" aria-live="polite">
              {typingNow}
            </p>
          ) : (
            <p className="truncate text-sm leading-tight text-fg-muted">
              {otherOnline && <span className="text-success">En ligne · </span>}
              {headerLine(thread, me, jobs.label, services.name)}
            </p>
          )}
        </div>
        <div className="flex shrink-0 md:gap-1">
        {conversation.can_write && <StartMeetingButton conversationId={conversation.id} className={ICON_BUTTON} />}
        <button
          type="button"
          onClick={() => (searchOpen ? closeSearch() : setSearchOpen(true))}
          aria-label="Rechercher dans la discussion"
          title="Rechercher dans la discussion"
          aria-expanded={searchOpen}
          className={cn(ICON_BUTTON, searchOpen && "bg-surface-hover text-fg")}
        >
          <Search aria-hidden />
        </button>
        {reading ? (
          <button type="button" aria-label="Membres du groupe" title="Membres du groupe" className={ICON_BUTTON} onClick={() => setMembersOpen("members")}>
            <UsersRound aria-hidden />
          </button>
        ) : (
          <ThreadMenu muted={mutedNow} isGroup={isGroup} disabled={leaving} onToggleMute={() => void toggleMute()} onLeave={conversation.can_leave ? () => void leave() : undefined} onMembers={() => setMembersOpen("members")} onRename={!conversation.automatic && canManageGroup(groupRights, conversation.department) ? () => setMembersOpen("rename") : undefined} onPlan={conversation.can_write ? () => setPlanning("new") : undefined} />
        )}
        </div>
      </header>
      {searchOpen && (
        <div className="relative z-10 shrink-0 border-b border-border bg-bg px-3 py-2">
          <div className="flex items-center gap-2">
            <SearchField
              label="Rechercher dans la discussion"
              value={threadQuery}
              onChange={(value) => {
                setThreadQuery(value);
                setPicked(false);
              }}
              onKeyDown={(e) => e.key === "Escape" && closeSearch()}
              placeholder="Rechercher dans la discussion"
              autoFocus
              className="min-w-0 flex-1"
              inputClassName="h-10"
            />
            <button type="button" onClick={closeSearch} aria-label="Fermer la recherche" className={ICON_BUTTON}>
              <X aria-hidden />
            </button>
          </div>
          {inThread.hits !== null && !picked && (
            <ul className="chat-scroll absolute inset-x-0 top-full max-h-[min(24rem,55vh)] overflow-y-auto border-b border-border bg-surface-raised px-2 py-1 shadow-lg">
              <FoundMessages
                found={inThread}
                meId={me.staffId}
                onOpen={(hit) => {
                  setPicked(true);
                  setFocus({ id: hit.id, n: (focus?.n ?? 0) + 1 });
                }}
              />
            </ul>
          )}
        </div>
      )}
      {!reading && <ConversationCall conversationId={conversation.id} title={conversationTitle(conversation)} me={{ name: me.name, username: me.username ?? "" }} incoming={incoming} />}
      {planning === "new" && <PlanMeetingSheet conversationId={conversation.id} event={null} onClose={() => setPlanning(null)} />}
      {planning && planning !== "new" && <PlannedMeetingSheet event={planning} me={me.staffId} inConversation onClose={() => setPlanning(null)} />}
      {isGroup && <GroupMembers open={membersOpen !== false} renaming={membersOpen === "rename"} onClose={() => setMembersOpen(false)} conversation={conversation} members={thread.members} meId={me.staffId} people={people} rights={groupRights} />}
      {leaving && (
        <p className="flex shrink-0 items-center justify-center gap-2 border-b border-border py-2 text-sm text-fg-secondary" role="status">
          <LoaderCircle className="size-4 animate-spin" aria-hidden />
          Vous quittez la discussion…
        </p>
      )}

      <div ref={older.scroller} className="chat-scroll min-h-0 flex-1 overflow-y-auto [overflow-anchor:none]" role="log" aria-live="polite">
        <div className="flex flex-col px-3 py-3 md:px-[5%]">
          {older.more ? (
            <p ref={older.top} className="flex justify-center py-2 text-fg-muted" role="status">
              <LoaderCircle className="size-4 animate-spin" aria-label="Chargement des messages précédents" />
            </p>
          ) : (
            shown.length > 0 && <p className="mb-1 self-center px-3 py-1 text-xs text-fg-muted">Début de la discussion</p>
          )}
          {shown.length === 0 && outbox.length === 0 && (
            <p className="mx-auto mt-8 rounded-lg bg-surface px-4 py-2 text-center text-sm text-fg-muted shadow-sm">{!conversation.can_write ? "Aucun message pour l’instant." : "Aucun message pour l’instant. Écrivez le premier."}</p>
          )}
          {shown.map((message, i) => {
            const day = formatDate(message.created_at);
            const newDay = day !== previousDay;
            previousDay = day;
            const prev = shown[i - 1];
            const firstOfRun = newDay || !prev || prev.kind !== "text" || prev.sender_staff_id !== message.sender_staff_id;
            return (
              <div key={message.id} data-message-id={message.id} className={cn("-mx-2 flex flex-col rounded-xl px-2 transition-colors duration-700", lit === message.id && "bg-brand-subtle")}>
                {newDay && <p className="my-3 self-center rounded-full bg-surface px-3 py-1 text-xs font-medium text-fg-secondary shadow-sm">{dayLabel(day)}</p>}
                {i === firstNewIndex && (
                  <p ref={newMark} className="my-3 flex scroll-mt-4 items-center gap-3 text-xs font-medium text-fg-secondary" role="separator">
                    <span className="h-px flex-1 bg-border-strong" aria-hidden />
                    {newCount} nouveau{newCount > 1 ? "x" : ""} message{newCount > 1 ? "s" : ""}
                    <span className="h-px flex-1 bg-border-strong" aria-hidden />
                  </p>
                )}
                {message.kind === "meeting" ? (
                  <MeetingLine message={message} mine={message.sender_staff_id === me.staffId} group={isGroup} canJoin={!reading} />
                ) : message.kind === "plan" ? (
                  <PlanLine message={message} mine={message.sender_staff_id === me.staffId} group={isGroup} canJoin={!reading} onOpen={setPlanning} />
                ) : (
                <Bubble
                  message={message}
                  mentions={edits.has(message.id) ? namesIn(message.body) : mentionNames(message.mentions, message.mentions_all)}
                  mine={message.sender_staff_id === me.staffId}
                  firstOfRun={firstOfRun}
                  showSender={isGroup}
                  username={message.sender_staff_id ? usernames.get(message.sender_staff_id) ?? null : null}
                  quoted={message.reply_to_id ? byId.get(message.reply_to_id) : undefined}
                  readBy={message.sender_staff_id === me.staffId ? readersOf(message).length > 0 : null}
                  onOpenAttachment={openAttachment}
                  images={images}
                  onReply={conversation.can_write ? reply : undefined}
                  onEdit={edit}
                  onDelete={(m) => void remove(m)}
                  me={me.staffId}
                  nameOf={nameOf}
                  onReact={(m, emoji) => void react(m, emoji)}
                  readOnly={reading}
                  canSeeHistory={canSeeHistory}
                />
                )}
              </div>
            );
          })}
          {outbox.map((e) => (
            <OutgoingBubble key={e.key} entry={e} mentions={namesIn(e.body)} quoted={e.replyToId ? byId.get(e.replyToId) : undefined} onRetry={() => void deliver(e.key)} onDiscard={() => discard(e.key)} />
          ))}
          <div ref={bottom} />
        </div>
      </div>

      {reading ? (
        <div className="flex shrink-0 flex-col items-center gap-2 border-t border-border px-4 py-3 sm:flex-row sm:justify-between">
          <p className="text-center text-sm text-fg-secondary sm:text-left">Vous lisez ce groupe sans en être membre.</p>
          <Button size="sm" leftIcon={<UserPlus aria-hidden />} onClick={join} disabled={isPending} className="w-full sm:w-auto">
            M’ajouter pour écrire
          </Button>
        </div>
      ) : silent ? (
        <p className="shrink-0 border-t border-border px-4 py-4 text-center text-sm text-fg-secondary">Seuls la direction, les RH et les chefs écrivent ici.</p>
      ) : (
      <form
        className="relative shrink-0 px-3 pb-3 pt-1 md:px-4 md:pb-4"
        onSubmit={(e) => {
          e.preventDefault();
          void submit();
        }}
      >
        {choices.length > 0 && <MentionList id={mentionListId} choices={choices} active={activeChoice} onPick={pickMention} />}
        {(replyTo || editing || files.length > 0) && (
          <div className="mb-2 rounded-xl border border-border bg-surface-raised px-2 pb-1 pt-2">
            {(replyTo || editing) && (
              <div className="flex items-center gap-2 rounded-lg bg-[var(--chat-quote)] py-1.5 pl-3 pr-1 text-sm" style={{ boxShadow: `inset 3px 0 0 ${editing ? "var(--brand)" : nameColor(replyTo!.sender_staff_id)}` }}>
                <span className="min-w-0 flex-1">
                  <span className="block text-xs font-medium" style={{ color: editing ? "var(--text-primary)" : nameColor(replyTo!.sender_staff_id) }}>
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
        <div className="flex min-h-12 items-end gap-0.5 rounded-2xl border border-border-strong bg-bg px-1.5 focus-within:border-[var(--accent-ring)]">
          <input ref={fileInput} type="file" multiple hidden accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv" onChange={(e) => pick(e.target.files)} />
          {!editing && (
            <button
              type="button"
              onClick={() => fileInput.current?.click()}
              disabled={files.length >= ATTACHMENTS_PER_MESSAGE}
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
              onChange={(e) => {
                setText(e.target.value);
                setCaret(e.target.selectionStart);
                setMentionActive(null);
                if (!e.target.value.includes("@")) setMentionClosed(null);
                if (e.target.value.trim() && !reading) older.sendTyping();
              }}
              onSelect={(e) => setCaret(e.currentTarget.selectionStart)}
              aria-autocomplete={isGroup ? "list" : undefined}
              aria-controls={choices.length ? mentionListId : undefined}
              aria-activedescendant={choices.length ? `${mentionListId}-${activeChoice}` : undefined}
              onKeyDown={(e) => {
                if (onMentionKey(e)) return;
                // Enter sends on a keyboard; Shift+Enter makes a new line. On a phone, Enter makes a new line.
                if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing && window.matchMedia("(pointer: fine)").matches) {
                  e.preventDefault();
                  void submit();
                }
              }}
              placeholder="Écrire un message"
              className="block max-h-36 w-full resize-none bg-transparent px-1.5 py-3 text-base leading-6 text-fg outline-none placeholder:text-fg-muted [field-sizing:content] md:text-sm"
            />
          </label>
          {somethingToSend || editing ? (
            <button
              type="submit"
              disabled={!somethingToSend}
              aria-label={editing ? "Enregistrer la modification" : "Envoyer"}
              title={editing ? "Enregistrer" : "Envoyer"}
              className="focus-ring my-0.5 grid size-11 shrink-0 place-items-center rounded-full text-brand transition-opacity disabled:opacity-40 [&>svg]:size-6"
            >
              {editing ? <Check aria-hidden /> : <SendHorizontal aria-hidden />}
            </button>
          ) : (
            <VoiceRecorder onRecorded={(recording) => void sendVoice(recording)} onError={(message) => flash("danger", message)} maxSeconds={VOICE_MAX_SECONDS} minMs={VOICE_MIN_MS} className="my-0.5 size-11 [&>svg]:size-[22px]" />
          )}
        </div>
      </form>
      )}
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
function ThreadMenu({
  muted,
  isGroup,
  disabled,
  onToggleMute,
  onLeave,
  onMembers,
  onRename,
  onPlan,
}: {
  muted: boolean;
  /** A group: its members, and leaving it (a direct conversation is never left). */
  isGroup: boolean;
  disabled: boolean;
  onToggleMute: () => void;
  /** Left out where one cannot leave: an automatic group. */
  onLeave?: () => void;
  onMembers: () => void;
  /** Whoever manages the group renames it. */
  onRename?: () => void;
  onPlan?: () => void;
}) {
  const [open, setOpen] = useState(false);
  const anchor = useRef<HTMLButtonElement>(null);
  const close = () => setOpen(false);
  return (
    <>
      <button ref={anchor} type="button" onClick={() => setOpen(true)} disabled={disabled} aria-label="Plus d’options" title="Plus d’options" aria-haspopup="menu" aria-expanded={open} className={ICON_BUTTON}>
        <EllipsisVertical aria-hidden />
      </button>
      <Menu open={open} onClose={close} anchorRef={anchor} label="Options de la discussion" className="w-64">
        {isGroup && <MenuItem icon={<UsersRound />} label="Membres du groupe" onClick={() => (close(), onMembers())} />}
        {isGroup && onRename && <MenuItem icon={<Pencil />} label="Renommer le groupe" onClick={() => (close(), onRename())} />}
        {onPlan && <MenuItem icon={<CalendarPlus />} label="Planifier une réunion" onClick={() => (close(), onPlan())} />}
        <MenuItem icon={muted ? <BellRing /> : <BellOff />} label={muted ? "Réactiver les alertes" : "Mettre en sourdine"} onClick={() => (close(), onToggleMute())} />
        {isGroup && onLeave && <MenuItem icon={<LogOut />} label="Quitter le groupe" tone="danger" onClick={() => (close(), onLeave())} />}
      </Menu>
    </>
  );
}

/**
 * What an edited or deleted message said before, oldest first, then how it reads now.
 * Read when opened (messages.history); a file a deletion removed opens through a short link.
 */
function HistoryPopover({ open, onClose, anchorRef, align, message }: { open: boolean; onClose: () => void; anchorRef: React.RefObject<HTMLDivElement | null>; align: "start" | "end"; message: Message }) {
  const [revisions, setRevisions] = useState<MessageRevision[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { flash } = useActions();
  useEffect(() => {
    if (!open) return;
    let stale = false;
    setError(null);
    void messageHistory(message.id)
      .then((res) => {
        if (stale) return;
        if (res.success) setRevisions(res.data);
        else setError(res.error);
      })
      .catch(() => !stale && setError("Impossible de lire l’historique."));
    return () => {
      stale = true;
    };
  }, [open, message.id, message.edited_at, message.deleted_at]);
  const openFile = async (revisionId: number, index: number) => {
    const res = await revisionFileLink(revisionId, index).catch(() => null);
    if (res?.success) window.open(res.data.url, "_blank", "noopener");
    else flash("danger", res?.error || "Impossible d’ouvrir le fichier.");
  };
  const when = (iso: string) => `${formatDate(iso)} à ${formatTime(iso)}`;
  return (
    <AnchoredPopover open={open} onClose={onClose} anchorRef={anchorRef} align={align} role="dialog" aria-label="Historique du message" className="w-80 max-w-[calc(100vw-1rem)] p-1">
      <p className="px-3 pb-1 pt-2 text-xs font-medium text-fg-muted">Historique · envoyé le {when(message.created_at)}</p>
      {error ? (
        <p className="px-3 py-2 text-sm text-danger">{error}</p>
      ) : revisions === null ? (
        <p className="flex items-center gap-2 px-3 py-2 text-sm text-fg-muted">
          <LoaderCircle className="size-4 animate-spin" aria-hidden /> Chargement…
        </p>
      ) : (
        <ol className="max-h-80 overflow-y-auto">
          {revisions.map((r) => (
            <li key={r.id} className="border-b border-border px-3 py-2 last:border-b-0">
              <p className="text-xs text-fg-muted">{r.kind === "delete" ? `Supprimé le ${when(r.changed_at)}` : `Modifié le ${when(r.changed_at)}, avant :`}</p>
              {r.body ? <p className="mt-0.5 whitespace-pre-wrap break-words text-sm text-fg"><LinkedText text={r.body} /></p> : r.files.length === 0 && <p className="mt-0.5 text-sm italic text-fg-muted">Sans texte</p>}
              {r.files.length > 0 && (
                <ul className="mt-1 space-y-0.5">
                  {r.files.map((f, i) => (
                    <li key={i}>
                      <button type="button" onClick={() => void openFile(r.id, i)} className="focus-ring flex w-full items-center gap-2 rounded-md px-1 py-1 text-left text-sm text-fg hover:bg-surface-hover">
                        <FileText className="size-4 shrink-0 text-fg-muted" aria-hidden />
                        <span className="min-w-0 flex-1 truncate">{f.name}</span>
                        <span className="shrink-0 text-xs text-fg-muted">{formatBytes(f.size_bytes)}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </li>
          ))}
          {!message.deleted_at && (
            <li className="px-3 py-2">
              <p className="text-xs text-fg-muted">Version actuelle :</p>
              <p className="mt-0.5 whitespace-pre-wrap break-words text-sm text-fg"><LinkedText text={message.body} /></p>
            </li>
          )}
          {revisions.length === 0 && <li className="px-3 py-2 text-sm text-fg-muted">Aucune version antérieure enregistrée (modifié avant la mise en place de l’historique).</li>}
        </ol>
      )}
    </AnchoredPopover>
  );
}

/**
 * The conversation's messages: the server's newest page, older pages loaded when the top
 * comes into view (the scroll position stays put), the messages newer ones have since
 * pushed out of that page, and what the conversation's private channel brings live
 * (migration 20261209120000): each event names a message, read again as it is now.
 */
function useThreadMessages(conversationId: number, page: Message[], pageMore: boolean, focusId: number | null, meId: number) {
  const router = useRouter();
  const [live, setLive] = useState<ReadonlyMap<number, Message>>(new Map());
  const [reads, setReads] = useState<ReadonlyMap<number, string>>(new Map());
  const [kept, setKept] = useState<Message[]>([]);
  const [keptMore, setKeptMore] = useState<boolean | null>(null);
  const [loading, setLoading] = useState(false);
  const [missing, setMissing] = useState<string | null>(null);
  // who is typing, until when (ms); nothing is stored, a « typing » broadcast lasts TYPING_SHOWN
  const [typingUntil, setTypingUntil] = useState<ReadonlyMap<number, number>>(new Map());
  const channel = useRef<RealtimeChannel | null>(null);
  const lastTypingSent = useRef(0);
  const sought = useRef<number | null>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const top = useRef<HTMLParagraphElement>(null);
  const fromBottom = useRef<number | null>(null);
  const previousPage = useRef(page);

  useEffect(() => {
    const before = previousPage.current;
    previousPage.current = page;
    const floor = page[0];
    const dropped = floor ? before.filter((m) => isBefore(m, floor)) : [];
    if (dropped.length) setKept((k) => [...k.filter((m) => !dropped.some((d) => d.id === m.id)), ...dropped].sort((a, b) => (isBefore(a, b) ? -1 : 1)));
  }, [page]);

  // a fresh page from the server replaces what came live before it
  useEffect(() => setLive((l) => (l.size ? new Map([...l].filter(([id]) => !page.some((m) => m.id === id))) : l)), [page]);

  const more = keptMore ?? pageMore;
  const all = useMemo(() => {
    const base = page[0] ? [...kept.filter((m) => isBefore(m, page[0])), ...page] : [...kept, ...page];
    if (!live.size) return base;
    const ids = new Set(base.map((m) => m.id));
    const merged = base.map((m) => live.get(m.id) ?? m);
    // a change to a message not loaded yet waits for its page
    const added = [...live.values()].filter((m) => !ids.has(m.id) && !(more && base[0] && isBefore(m, base[0])));
    return added.length ? [...merged, ...added].sort((a, b) => (isBefore(a, b) ? -1 : 1)) : merged;
  }, [kept, page, live, more]);

  useEffect(() => {
    const supabase = createClient();
    let disposed = false;
    let wasDown = false;
    // several events for one message (sent, then its files): only the latest answer counts
    const asked = new Map<number, number>();
    const fetchMessage = async (id: number) => {
      if (!Number.isInteger(id)) return;
      const turn = (asked.get(id) ?? 0) + 1;
      asked.set(id, turn);
      const res = await loadOneMessage(conversationId, id);
      if (disposed || asked.get(id) !== turn || !res.success || !res.data) return;
      const message = res.data;
      setLive((l) => new Map(l).set(id, message));
      // their message arrived: they are no longer typing
      const sender = message.sender_staff_id;
      if (sender !== null) setTypingUntil((t) => (t.has(sender) ? new Map([...t].filter(([s]) => s !== sender)) : t));
    };
    const build = () =>
      (channel.current = supabase
        .channel(`conversation:${conversationId}`, { config: { private: true } })
        .on("broadcast", { event: "typing" }, ({ payload }) => {
          const staffId = Number(payload?.staff_id);
          if (Number.isInteger(staffId) && staffId !== meId) setTypingUntil((t) => new Map(t).set(staffId, Date.now() + TYPING_SHOWN));
        })
        .on("broadcast", { event: "message" }, ({ payload }) => void fetchMessage(Number(payload?.message_id)))
        .on("broadcast", { event: "read" }, ({ payload }) => {
          const staffId = Number(payload?.staff_id);
          const at = String(payload?.last_read_at ?? "");
          if (Number.isInteger(staffId) && !Number.isNaN(Date.parse(at))) setReads((r) => new Map(r).set(staffId, at));
        })
        // members or name changed: rare, the page is read again
        .on("broadcast", { event: "details" }, () => router.refresh()));
    const leave = subscribeSignedIn(supabase, build, (status) => {
      if (disposed) return;
      if (status === "SUBSCRIBED") {
        if (wasDown) router.refresh(); // catch up on what came while disconnected
        wasDown = false;
      } else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") wasDown = true;
    });
    return () => {
      disposed = true;
      channel.current = null;
      leave();
    };
  }, [conversationId, router, meId]);

  // an indicator goes when its time is up
  useEffect(() => {
    if (!typingUntil.size) return;
    const next = Math.min(...typingUntil.values());
    const wait = setTimeout(() => setTypingUntil((t) => new Map([...t].filter(([, until]) => until > Date.now()))), Math.max(next - Date.now(), 0) + 50);
    return () => clearTimeout(wait);
  }, [typingUntil]);
  const typing = useMemo(() => [...typingUntil.keys()], [typingUntil]);

  /** Tells the others I am typing: at most once every TYPING_RESEND, while I type. */
  const sendTyping = useCallback(() => {
    const now = Date.now();
    if (!channel.current || now - lastTypingSent.current < TYPING_RESEND) return;
    lastTypingSent.current = now;
    void channel.current.send({ type: "broadcast", event: "typing", payload: { staff_id: meId } });
  }, [meId]);

  const load = useCallback(async () => {
    const first = all[0];
    if (loading || !more || !first) return;
    setLoading(true);
    const res = await loadOlderMessages(conversationId, { created_at: first.created_at, id: first.id });
    setLoading(false);
    if (!res.success) return;
    const el = scroller.current;
    if (el) fromBottom.current = el.scrollHeight - el.scrollTop;
    setKept((k) => [...res.data.messages, ...k]);
    setKeptMore(res.data.more);
  }, [all, conversationId, loading, more]);

  useLayoutEffect(() => {
    const el = scroller.current;
    if (el && fromBottom.current !== null) el.scrollTop = el.scrollHeight - fromBottom.current;
    fromBottom.current = null;
  }, [kept]);

  useEffect(() => {
    const el = top.current;
    if (!el || !more || loading) return;
    const watch = new IntersectionObserver((entries) => entries[0]?.isIntersecting && void load(), { root: scroller.current, rootMargin: "400px 0px 0px 0px" });
    watch.observe(el);
    return () => watch.disconnect();
  }, [load, more, loading]);

  // a found message not loaded yet: it and everything up to what is on screen, in one go
  useEffect(() => {
    if (!focusId || sought.current === focusId || all.some((m) => m.id === focusId)) return;
    sought.current = focusId;
    const first = all[0];
    void loadAroundMessage(conversationId, focusId, first ? { created_at: first.created_at, id: first.id } : undefined).then((res) => {
      if (!res.success) return setMissing(res.error);
      const ids = new Set(res.data.messages.map((m) => m.id));
      setKept((k) => [...res.data.messages, ...k.filter((m) => !ids.has(m.id))].sort((a, b) => (isBefore(a, b) ? -1 : 1)));
      setKeptMore(res.data.more);
    });
  }, [focusId, all, conversationId]);

  return { all, more, scroller, top, reads, missing, typing, sendTyping };
}

const TYPING_RESEND = 3000;
const TYPING_SHOWN = 5000;

/* ───────────── a message on its way ───────────── */

type OutgoingFile = { file: File; state: "waiting" | "uploading" | "sent" | "failed"; uploaded?: AttachmentInput; voice?: { durationMs: number; waveform: number[] } };
interface Outgoing {
  key: string;
  body: string;
  replyToId: number | null;
  files: OutgoingFile[];
  state: "sending" | "failed";
  error?: string;
  /** The message's number once the server saved it; the bubble goes when the list shows it. */
  sentId?: number;
}

const FILE_STATE: Record<OutgoingFile["state"], string> = { waiting: "En attente", uploading: "Envoi…", sent: "Envoyé", failed: "Échec" };

/** My message as it leaves: « Envoi… » with each file's progress, or the failure and a retry. */
function OutgoingBubble({ entry, mentions, quoted, onRetry, onDiscard }: { entry: Outgoing; mentions: string[]; quoted?: Message; onRetry: () => void; onDiscard: () => void }) {
  const failed = entry.state === "failed";
  return (
    <div className="mt-0.5 flex flex-col items-end" aria-live="polite">
      <div className={cn("chat-mine max-w-[85%] rounded-2xl px-3 pb-2 pt-2 text-sm leading-[1.4] md:max-w-[65%]", failed ? "ring-1 ring-danger" : !entry.sentId && "opacity-80")}>
        {quoted && (
          <div className="mb-1 flex overflow-hidden rounded-md bg-[var(--chat-quote)]">
            <span className="w-1 shrink-0" style={{ background: nameColor(quoted.sender_staff_id) }} aria-hidden />
            <span className="min-w-0 px-2 py-1">
              <span className="block truncate text-xs font-medium" style={{ color: nameColor(quoted.sender_staff_id) }}>
                {quoted.sender_name}
              </span>
              <span className="line-clamp-2 text-xs text-[var(--chat-meta)]">{quoted.body || "Pièce jointe"}</span>
            </span>
          </div>
        )}
        {entry.files.length > 0 && (
          <ul className="mb-1 flex flex-col gap-1">
            {entry.files.map((f, i) =>
              f.voice ? (
                <li key={`${f.file.name}-${i}`}>
                  <VoicePlayer durationMs={f.voice.durationMs} waveform={f.voice.waveform} status={f.state === "failed" ? "Échec" : "Envoi…"} />
                </li>
              ) : (
              <li key={`${f.file.name}-${i}`} className="flex min-w-48 items-center gap-2.5 rounded-md bg-[var(--chat-quote)] px-2.5 py-2">
                <span className="grid size-8 shrink-0 place-items-center rounded bg-black/15 [&>svg]:size-4">
                  {f.state === "uploading" ? <LoaderCircle className="animate-spin" aria-hidden /> : f.state === "failed" ? <CircleAlert className="text-danger" aria-hidden /> : isImage(f.file.type) ? <ImageIcon aria-hidden /> : <FileText aria-hidden />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-medium">{f.file.name}</span>
                  <span className="block text-xs text-[var(--chat-meta)]">
                    {formatBytes(f.file.size)} · {FILE_STATE[f.state]}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        )}
        {entry.body && <p className="whitespace-pre-wrap break-words"><LinkedText text={entry.body} mentions={mentions} /></p>}
        <p className={cn("mt-0.5 flex items-center justify-end gap-1 text-xs", failed ? "text-danger" : "text-[var(--chat-meta)]")}>
          {failed ? <CircleAlert className="size-3.5" aria-hidden /> : entry.sentId ? <Check className="size-3.5" aria-hidden /> : <Clock className="size-3.5" aria-hidden />}
          {failed ? "Non envoyé" : entry.sentId ? "Envoyé" : "Envoi…"}
        </p>
      </div>
      {failed && (
        <div className="mt-1 flex items-center gap-2 text-xs">
          <span className="text-danger">{entry.error}</span>
          <button type="button" onClick={onRetry} className="focus-ring inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-medium text-fg hover:bg-surface-hover">
            <RotateCw className="size-3.5" aria-hidden />
            Réessayer
          </button>
          <button type="button" onClick={onDiscard} className="focus-ring rounded-md px-1.5 py-0.5 text-fg-muted hover:bg-surface-hover hover:text-fg">
            Supprimer
          </button>
        </div>
      )}
    </div>
  );
}

/* ───────────── one message ───────────── */

function Bubble({
  message,
  mentions,
  mine,
  firstOfRun,
  showSender,
  username,
  quoted,
  readBy,
  onOpenAttachment,
  images,
  onReply,
  onEdit,
  onDelete,
  me,
  nameOf,
  onReact,
  readOnly = false,
  canSeeHistory = false,
}: {
  message: Message;
  /** The names it tags. */
  mentions: string[];
  mine: boolean;
  firstOfRun: boolean;
  /** Groups: the sender's name and face on the first message of their run. */
  showSender: boolean;
  username: string | null;
  quoted?: Message;
  /** My message: whether someone else has read it; null for someone else's message. */
  readBy: boolean | null;
  onOpenAttachment: (a: Attachment) => void;
  /** The thread's picture links (useImageLinks). */
  images: ReturnType<typeof useImageLinks>;
  /** Left out where one only reads. */
  onReply?: (m: Message) => void;
  onEdit: (m: Message) => void;
  onDelete: (m: Message) => void;
  /** My staff id: my reaction is marked and can be taken back. */
  me: number;
  /** A reaction's author, by name (« Vous » for me). */
  nameOf: (staffId: number) => string;
  /** Picks a reaction (the same emoji again takes it back). */
  onReact: (m: Message, emoji: string) => void;
  /** Read without being a member (the admin in a group): copy only. */
  readOnly?: boolean;
  /** messages.history: what an edited or deleted message said before. */
  canSeeHistory?: boolean;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  // when the menu opened: whether editing and deleting are still allowed, and for how long
  const [menuAt, setMenuAt] = useState(0);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [reactOpen, setReactOpen] = useState(false);
  // the « + » of the reaction bar: every emoji instead of the quick six
  const [moreEmojis, setMoreEmojis] = useState(false);
  const [whoOpen, setWhoOpen] = useState(false);
  const bubble = useRef<HTMLDivElement>(null);
  const chipsRow = useRef<HTMLDivElement>(null);
  const deleted = message.deleted_at !== null;
  const hasHistory = canSeeHistory && (deleted || message.edited_at !== null);
  const { flash } = useActions();
  const openMenu = () => {
    setMenuAt(Date.now());
    setMenuOpen(true);
  };
  const closeMenu = () => setMenuOpen(false);
  const minutesLeft = (minutes: number) => Math.max(1, Math.ceil((Date.parse(message.created_at) + minutes * 60_000 - menuAt) / 60_000));
  const editable = mine && !readOnly && canStillEdit(message, menuAt);
  const deletable = mine && !readOnly && canStillDelete(message, menuAt);
  const copy = async () => {
    closeMenu();
    try {
      await navigator.clipboard.writeText(message.body);
      flash("success", "Message copié.");
    } catch {
      flash("danger", "Impossible de copier le message.");
    }
  };
  const myReaction = message.reactions.find((r) => r.staff_id === me)?.emoji ?? null;
  const chips = deleted ? [] : groupReactions(message.reactions, me);
  const closeReact = () => {
    setReactOpen(false);
    setMoreEmojis(false);
  };
  const pick = (emoji: string) => {
    closeReact();
    onReact(message, emoji);
  };
  // who reacted: mine first, then in the order given
  const reactors = [...message.reactions].sort((a, b) => Number(b.staff_id === me) - Number(a.staff_id === me));
  const withFace = showSender && !mine;
  const time = `${message.edited_at && !deleted ? "modifié " : ""}${formatTime(message.created_at)}`;

  // A phone has no hover: a tap on the bubble opens its menu. The menu and the reaction
  // bar are portals, so React still bubbles their clicks up to here: only a tap on the
  // bubble itself counts, or picking « Réagir » or an emoji would reopen the menu.
  const tapToOpen = (e: ReactMouseEvent) => {
    if (!bubble.current?.contains(e.target as Node) || (e.target as Element).closest("a")) return;
    if ((!deleted || hasHistory) && window.matchMedia("(hover: none)").matches) openMenu();
  };

  // time, and for my messages: ✓ sent, ✓✓ read (by someone)
  const receipt = !mine || deleted || readBy === null ? null : readBy ? "Lu" : "Envoyé";
  const meta = (
    <>
      {time}
      {receipt &&
        (!readBy ? (
          <Check className="ml-0.5 inline size-3.5 -translate-y-px" aria-label={receipt} />
        ) : (
          <CheckCheck className="ml-0.5 inline size-3.5 -translate-y-px text-[var(--chat-read)]" aria-label={receipt} />
        ))}
    </>
  );

  return (
    <div className={cn("group/row flex items-center gap-1.5", mine ? "flex-row-reverse" : "flex-row", firstOfRun ? "mt-3" : "mt-0.5", chips.length > 0 && "mb-1")}>
      {withFace && <span className="w-8 shrink-0 self-start">{firstOfRun && <Avatar src={avatarSrc({ username })} name={message.sender_name} />}</span>}
      <div className={cn("flex min-w-0 max-w-[85%] flex-col md:max-w-[65%]", mine ? "items-end" : "items-start")}>
      <div
        ref={bubble}
        onClick={tapToOpen}
        className={cn(
          "group relative max-w-full rounded-2xl px-3 pb-2 pt-2 text-sm leading-[1.4]",
          mine ? "chat-mine" : "chat-theirs",
          firstOfRun && (mine ? "rounded-tr-md" : "rounded-tl-md")
        )}
      >
        {withFace && firstOfRun && (
          <p className="mb-0.5 truncate pr-6 text-xs font-semibold text-fg-muted">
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
              <span className="line-clamp-2 text-xs text-[var(--chat-meta)]">{quoted.deleted_at ? "Message supprimé" : quoted.body || "Pièce jointe"}</span>
            </span>
          </div>
        )}

        {message.attachments.length > 0 && !deleted && (
          <ul className="mb-1 flex flex-col gap-1">
            {message.attachments.map((a) =>
              isViewableImage(a.mime_type) && !images.gaveUp.has(a.id) ? (
                <li key={a.id}>
                  {images.urls[a.id] ? (
                    <ImageViewer
                      src={images.urls[a.id]}
                      alt={`Image envoyée par ${message.sender_name}`}
                      caption={
                        <>
                          <span className="block truncate font-medium">{message.sender_name}</span>
                          <span className="block text-xs text-white/75">
                            {formatDate(message.created_at)} · {formatTime(message.created_at)}
                          </span>
                        </>
                      }
                      onDownload={() => onOpenAttachment(a)}
                      onError={() => images.broken(a.id)}
                      className={IMAGE_BOX}
                    />
                  ) : (
                    // the link is on its way: the picture's place, so nothing moves when it comes
                    <span className={cn(IMAGE_BOX, "block animate-pulse bg-black/10 motion-reduce:animate-none")} aria-hidden />
                  )}
                </li>
              ) : isVoice(a.mime_type) ? (
              <li key={a.id}>
                <VoicePlayer source={() => voiceLink(a.id).then((res) => (res.success ? res.data.url : null))} durationMs={a.duration_ms} waveform={a.waveform} />
              </li>
              ) : (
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
                    <span className="block truncate text-sm font-medium">{a.name}</span>
                    <span className="block text-xs text-[var(--chat-meta)]">{formatBytes(a.size_bytes)}</span>
                  </span>
                </button>
              </li>
              )
            )}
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
            <LinkedText text={message.body} mentions={mentions} />
          )}
          <span className="invisible inline-block select-none pl-3 text-xs" aria-hidden>
            {meta}
          </span>
        </p>
        <span className="absolute bottom-1 right-2 text-xs tabular-nums text-[var(--chat-meta)]">{meta}</span>

        {(!deleted || hasHistory) && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              openMenu();
            }}
            aria-label="Actions sur le message"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            className={cn(
              "focus-ring absolute right-1 top-1 grid size-6 place-items-center rounded-full text-[var(--chat-meta)] opacity-0 transition-opacity focus-visible:opacity-100 group-hover:opacity-100 [@media(hover:none)]:hidden",
              mine ? "bg-brand" : "bg-[var(--surface)]",
              menuOpen && "opacity-100"
            )}
          >
            <ChevronDown className="size-4" aria-hidden />
          </button>
        )}
        <AnchoredPopover
          open={reactOpen}
          onClose={closeReact}
          anchorRef={bubble}
          align={mine ? "end" : "start"}
          role="dialog"
          aria-label="Réagir au message"
          className={moreEmojis ? "w-[19rem] p-2" : "rounded-full p-1"}
        >
          {moreEmojis ? (
            <div className="grid grid-cols-8 gap-0.5">
              {EMOJIS.map((e) => (
                <button
                  key={e}
                  type="button"
                  onClick={() => pick(e)}
                  aria-label={e === myReaction ? `Retirer ${e}` : `Réagir ${e}`}
                  aria-pressed={e === myReaction}
                  className={cn("focus-ring grid size-9 place-items-center rounded-lg text-xl hover:bg-surface-hover", e === myReaction && "bg-brand-subtle")}
                >
                  {e}
                </button>
              ))}
            </div>
          ) : (
            <div className="flex items-center gap-0.5">
              {REACTIONS.map((r) => (
                <button
                  key={r}
                  type="button"
                  aria-label={r === myReaction ? `Retirer ${r}` : `Réagir ${r}`}
                  aria-pressed={r === myReaction}
                  onClick={() => pick(r)}
                  className={cn(
                    "focus-ring grid size-10 place-items-center rounded-full text-2xl transition-transform hover:scale-110 hover:bg-surface-hover",
                    r === myReaction && "bg-brand-subtle"
                  )}
                >
                  {r}
                </button>
              ))}
              <span className="mx-0.5 h-6 w-px bg-border" aria-hidden />
              <button
                type="button"
                aria-label="Plus de réactions"
                onClick={() => setMoreEmojis(true)}
                className="focus-ring grid size-10 place-items-center rounded-full bg-surface-hover text-fg-secondary hover:text-fg"
              >
                <Plus className="size-5" aria-hidden />
              </button>
            </div>
          )}
        </AnchoredPopover>

        <AnchoredPopover open={menuOpen} onClose={closeMenu} anchorRef={bubble} align={mine ? "end" : "start"} role="menu" aria-label="Actions sur le message" className="w-56 p-1">
          {!readOnly && !deleted && onReply && <MenuItem icon={<CornerUpLeft />} label="Répondre" onClick={() => (closeMenu(), onReply(message))} />}
          {message.body && <MenuItem icon={<Copy />} label="Copier" onClick={() => void copy()} />}
          {!readOnly && !deleted && <MenuItem icon={<SmilePlus />} label="Réagir" onClick={() => (closeMenu(), setReactOpen(true))} />}
          {hasHistory && <MenuItem icon={<History />} label="Historique" onClick={() => (closeMenu(), setHistoryOpen(true))} />}
          {(editable || deletable) && (
            <>
              {editable && <MenuItem icon={<Pencil />} label="Modifier" badge={`${minutesLeft(EDIT_WINDOW_MINUTES)} min`} onClick={() => (closeMenu(), onEdit(message))} />}
              <span className="my-1 block h-px bg-border" aria-hidden />
              {deletable && <MenuItem icon={<Trash2 />} label="Supprimer" tone="danger" badge={`${minutesLeft(DELETE_WINDOW_MINUTES)} min`} onClick={() => (closeMenu(), onDelete(message))} />}
              <p className="px-3 pb-1.5 pt-1 text-xs leading-snug text-fg-muted">L’historique est conservé : la direction et les RH peuvent voir le texte d’origine.</p>
            </>
          )}
        </AnchoredPopover>
        {hasHistory && <HistoryPopover open={historyOpen} onClose={() => setHistoryOpen(false)} anchorRef={bubble} align={mine ? "end" : "start"} message={message} />}
      </div>
      {/* reactions: one chip per emoji, overlapping the bubble's lower edge; a tap shows who */}
      {chips.length > 0 && (
        <div ref={chipsRow} className="relative z-[1] -mt-1.5 flex flex-wrap gap-1 px-1.5">
          {chips.map((c) => (
            <button
              key={c.emoji}
              type="button"
              onClick={() => setWhoOpen(true)}
              aria-haspopup="dialog"
              aria-label={`${c.emoji} : ${c.staffIds.map(nameOf).join(", ")}`}
              className={cn(
                "focus-ring inline-flex h-6 items-center gap-1 rounded-full border px-1.5 text-sm leading-none shadow-sm transition-colors",
                c.mine ? "border-brand bg-brand-subtle" : "border-border bg-surface hover:bg-surface-hover"
              )}
            >
              <span aria-hidden>{c.emoji}</span>
              {c.count > 1 && (
                <span className="text-xs tabular-nums text-fg-secondary" aria-hidden>
                  {c.count}
                </span>
              )}
            </button>
          ))}
          <AnchoredPopover open={whoOpen} onClose={() => setWhoOpen(false)} anchorRef={chipsRow} align={mine ? "end" : "start"} role="dialog" aria-label="Réactions" className="w-64 p-1">
            <p className="px-3 pb-1 pt-2 text-xs font-medium text-fg-muted">
              {message.reactions.length} réaction{message.reactions.length > 1 ? "s" : ""}
            </p>
            <ul>
              {reactors.map((r) => (
                <li key={r.staff_id}>
                  {r.staff_id === me ? (
                    <button
                      type="button"
                      onClick={() => {
                        setWhoOpen(false);
                        onReact(message, r.emoji);
                      }}
                      className="focus-ring flex h-11 w-full items-center gap-3 rounded-md px-3 text-left text-sm hover:bg-surface-hover"
                    >
                      <span className="text-xl" aria-hidden>
                        {r.emoji}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-fg">Vous</span>
                        <span className="block text-xs text-fg-muted">Toucher pour retirer</span>
                      </span>
                    </button>
                  ) : (
                    <p className="flex h-11 items-center gap-3 px-3 text-sm">
                      <span className="text-xl" aria-hidden>
                        {r.emoji}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-fg">{nameOf(r.staff_id)}</span>
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </AnchoredPopover>
        </div>
      )}
      </div>
      {/* react: a face beside the bubble, on its free side (computer; a phone taps the bubble) */}
      {!deleted && (
        <button
          type="button"
          onClick={() => setReactOpen(true)}
          aria-label="Réagir"
          title="Réagir"
          className={cn(
            "focus-ring grid size-8 shrink-0 place-items-center rounded-full text-fg-muted opacity-0 transition-opacity hover:bg-surface-hover hover:text-fg focus-visible:opacity-100 group-hover/row:opacity-100 [@media(hover:none)]:hidden",
            reactOpen && "opacity-100"
          )}
        >
          <SmilePlus className="size-5" aria-hidden />
        </button>
      )}
    </div>
  );
}

