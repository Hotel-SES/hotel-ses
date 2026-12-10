"use server";

import { db, failed, ok, refuse } from "@/lib/server/actions-kit";
import { closeRoom, meetingPass, meetingsReady, openRoom, roomIsOpen, roomPeople } from "@/lib/server/livekit";
import { notify } from "@/lib/server/notify";
import { DAY_MS } from "@/lib/datetime";
import { cleanRecurrence, eventInstants, expandOccurrences, planProblem, plannedWhen, recurrenceLabel, type PlanInput, type Recurrence } from "@/lib/events";
import { deny, getOwnStaff, getSession } from "@/lib/server/session";
import { createAdminClient } from "@/utils/supabase/admin";

const NOT_READY = "Les réunions ne sont pas encore configurées sur ce serveur.";
const isId = (n: number) => Number.isSafeInteger(n) && n > 0;

type MeetingRow = { id: number; conversation_id: number; room: string; started_by: number | null; started_at: string };

/** Ends a meeting the database still calls live whose LiveKit room is gone (the webhook was missed). */
async function settleIfGone(meeting: MeetingRow): Promise<boolean> {
  // the room is opened right after the start: give it that moment
  if (Date.now() - new Date(meeting.started_at).getTime() < 30_000 || (await roomIsOpen(meeting.room))) return false;
  const { error } = await createAdminClient().rpc("meeting_end", { p_meeting: meeting.id });
  if (error) console.error("Failed to end a meeting whose room is gone:", error);
  return !error;
}

/**
 * Starts a meeting with the conversation's members, or joins the one already live
 * there. The others' app rings (meeting_start) and their phones get an alert.
 */
export async function startMeeting(conversationId: number) {
  const denied = await deny("messages.use");
  if (denied) return denied;
  if (!isId(conversationId)) return refuse("Discussion introuvable.");
  if (!meetingsReady()) return refuse(NOT_READY);
  const me = await getOwnStaff();
  if (!me) return refuse("Votre compte n’a pas de fiche d’employé.");

  const supabase = await db();
  const start = () => supabase.rpc("meeting_start", { p_conversation: conversationId }).single<MeetingRow>();
  let { data: meeting, error } = await start();
  if (error || !meeting) return error?.code === "42501" ? refuse("Seuls les membres de la discussion démarrent une réunion.") : failed("start a meeting", error ?? { message: "No meeting" });
  if (meeting.started_by !== me.id && (await settleIfGone(meeting))) {
    ({ data: meeting, error } = await start());
    if (error || !meeting) return failed("start a meeting", error ?? { message: "No meeting" });
  }

  try {
    await openRoom(meeting.room);
  } catch (err) {
    console.error("Failed to open a meeting room:", err);
    return refuse("Impossible d’ouvrir la réunion pour le moment.");
  }

  // a new meeting: the phones of the others (the app on screen already rings)
  if (meeting.started_by === me.id && Date.now() - new Date(meeting.started_at).getTime() < 30_000) {
    const admin = createAdminClient();
    const [{ data: others }, { data: conversation }] = await Promise.all([
      admin.from("conversation_members").select("staff_id").eq("conversation_id", conversationId).neq("staff_id", me.id),
      admin.from("conversations").select("kind, name").eq("id", conversationId).maybeSingle(),
    ]);
    await notify(
      (others ?? []).map((o) => o.staff_id as number),
      {
        kind: "meeting.started",
        title: conversation?.kind === "group" ? `Réunion · ${conversation.name ?? "Groupe"}` : me.fullName,
        body: conversation?.kind === "group" ? `${me.fullName} a démarré une réunion` : "Vous appelle en vidéo",
        link: `/meetings/${meeting.id}`,
        tag: `meeting-${meeting.id}`,
        ring: true,
      },
      // on screen the ring is the alert, and the thread keeps the meeting's line: no bell line, no toast
      { bell: false }
    );
  }
  return ok({ id: meeting.id });
}

/** A member's pass into a live meeting; the database notes that they came. */
export async function joinMeeting(meetingId: number) {
  const denied = await deny("messages.use");
  if (denied) return denied;
  if (!isId(meetingId)) return refuse("Réunion introuvable.");
  if (!meetingsReady()) return refuse(NOT_READY);
  const [session, me] = await Promise.all([getSession(), getOwnStaff()]);
  if (!session || !me) return refuse("Connectez-vous d’abord.");

  const supabase = await db();
  const { data: live } = await supabase.from("meetings").select("id, conversation_id, room, started_by, started_at").eq("id", meetingId).is("ended_at", null).maybeSingle<MeetingRow>();
  if (live && (await settleIfGone(live))) return refuse("Cette réunion est terminée.");
  const { data, error } = await supabase.rpc("meeting_join", { p_meeting: meetingId }).maybeSingle<{ room: string; conversation_id: number; started_at: string }>();
  if (error) return failed("join a meeting", error);
  if (!data) return refuse("Cette réunion est terminée.");
  try {
    await openRoom(data.room);
    const pass = await meetingPass(data.room, session.userId, me.fullName, session.username);
    return pass ? ok({ ...pass, conversationId: data.conversation_id, startedAt: data.started_at }) : refuse(NOT_READY);
  } catch (err) {
    console.error("Failed to sign a meeting pass:", err);
    return refuse("Impossible d’ouvrir la réunion pour le moment.");
  }
}

/** After leaving: the last one out ends the meeting at once rather than waiting for LiveKit. */
export async function leftMeeting(meetingId: number) {
  if (!isId(meetingId)) return ok();
  const session = await getSession();
  if (!session) return ok();
  const supabase = await db();
  const { data: meeting } = await supabase.from("meetings").select("id, room").eq("id", meetingId).is("ended_at", null).maybeSingle<{ id: number; room: string }>();
  if (!meeting) return ok();
  const still = (await roomPeople(meeting.room)).filter((identity) => identity !== session.userId);
  if (still.length > 0) return ok();
  const { error } = await createAdminClient().rpc("meeting_end", { p_meeting: meeting.id });
  if (error) console.error("Failed to end a meeting:", error);
  await closeRoom(meeting.room);
  return ok();
}

/* ───────────── planned meetings ───────────── */

type Who = { id: number; fullName: string };

/** The phones of the conversation's other members (the thread keeps the plan's line: no bell line). */
async function tellMembers(conversationId: number, me: Who, title: string, body: string) {
  const admin = createAdminClient();
  const [{ data: others }, { data: conversation }] = await Promise.all([
    admin.from("conversation_members").select("staff_id").eq("conversation_id", conversationId).neq("staff_id", me.id),
    admin.from("conversations").select("kind, name").eq("id", conversationId).maybeSingle(),
  ]);
  await notify(
    (others ?? []).map((o) => o.staff_id as number),
    { kind: "meeting.planned", title: conversation?.kind === "group" ? `${title} · ${conversation.name ?? "Groupe"}` : `${title} · ${me.fullName}`, body, link: `/messages/${conversationId}` },
    { bell: false }
  );
}

/**
 * A member plans a meeting in a conversation (eventId null), or its author changes it
 * (the whole series). Its guests are the conversation's members.
 */
export async function planMeeting(conversationId: number, eventId: number | null, input: PlanInput) {
  const denied = await deny("messages.use");
  if (denied) return denied;
  if (!isId(conversationId) || (eventId !== null && !isId(eventId))) return refuse("Réunion introuvable.");
  const problem = planProblem(input);
  if (problem) return refuse(problem);
  const me = await getOwnStaff();
  if (!me) return refuse("Votre compte n’a pas de fiche d’employé.");

  const { starts_at, ends_at } = eventInstants({ allDay: false, start: input.start, end: input.end });
  const supabase = await db();
  let before: { starts_at: string; ends_at: string; recurrence: Recurrence | null } | null = null;
  if (eventId !== null) {
    const { data } = await supabase.from("calendar_events").select("starts_at, ends_at, recurrence").eq("id", eventId).maybeSingle();
    before = data;
  }
  const recurrence = cleanRecurrence(input.recurrence);
  const { data: id, error } = await supabase.rpc("meeting_plan_save", {
    p_id: eventId,
    p_conversation: conversationId,
    p_title: input.title.trim(),
    p_note: input.note,
    p_starts: starts_at,
    p_ends: ends_at,
    p_recurrence: recurrence,
    p_rappels: [...new Set(input.rappels)],
  });
  if (error || typeof id !== "number") return error?.code === "42501" ? refuse(eventId ? "Seule la personne qui l’a planifiée modifie cette réunion." : "Seuls les membres de la discussion y planifient une réunion.") : failed("plan a meeting", error ?? { message: "No event" });

  const when = `${input.title.trim()} · ${plannedWhen({ starts_at, ends_at })}${recurrence ? ` · ${recurrenceLabel(recurrence, input.start.slice(0, 10)).toLowerCase()}` : ""}`;
  if (eventId === null) await tellMembers(conversationId, me, "Réunion prévue", when);
  else if (before && (Date.parse(before.starts_at) !== Date.parse(starts_at) || Date.parse(before.ends_at) !== Date.parse(ends_at) || JSON.stringify(cleanRecurrence(before.recurrence)) !== JSON.stringify(recurrence)))
    await tellMembers(conversationId, me, "Réunion déplacée", when);
  return ok({ id });
}

/** Its author cancels a planned meeting: one occurrence of a series, or all of it. */
export async function cancelPlannedMeeting(eventId: number, occurrence: string | null) {
  const denied = await deny("messages.use");
  if (denied) return denied;
  if (!isId(eventId) || (occurrence !== null && Number.isNaN(Date.parse(occurrence)))) return refuse("Réunion introuvable.");
  const me = await getOwnStaff();
  if (!me) return refuse("Votre compte n’a pas de fiche d’employé.");
  const supabase = await db();
  const { data: event } = await supabase.from("calendar_events").select("title, conversation_id, starts_at, ends_at, recurrence").eq("id", eventId).eq("layer", "meeting").maybeSingle();
  const { data: done, error } = await supabase.rpc("meeting_plan_delete", { p_id: eventId, p_occurrence: occurrence });
  if (error) return failed("cancel a planned meeting", error);
  if (!done || !event?.conversation_id) return refuse("Seule la personne qui l’a planifiée annule cette réunion.");
  const length = Date.parse(event.ends_at) - Date.parse(event.starts_at);
  const at = occurrence ?? event.starts_at;
  const when = plannedWhen({ starts_at: at, ends_at: new Date(Date.parse(at) + length).toISOString() });
  await tellMembers(event.conversation_id, me, "Réunion annulée", occurrence || !event.recurrence ? `${event.title} · ${when}` : `${event.title} · toutes les occurrences`);
  return ok();
}

/**
 * From 10 minutes before an occurrence of a planned meeting to its end: its meeting,
 * opened by the first member who comes (or the one already live in the conversation).
 */
export async function startPlannedMeeting(eventId: number, occurrence: string) {
  const denied = await deny("messages.use");
  if (denied) return denied;
  if (!isId(eventId) || Number.isNaN(Date.parse(occurrence))) return refuse("Réunion introuvable.");
  if (!meetingsReady()) return refuse(NOT_READY);
  const supabase = await db();
  const start = () => supabase.rpc("meeting_start_planned", { p_event: eventId, p_occurrence: occurrence }).single<MeetingRow>();
  let { data: meeting, error } = await start();
  if (error?.code === "22023") return refuse("Cette réunion s’ouvre 10 minutes avant son début et se ferme à sa fin.");
  if (error || !meeting) return error?.code === "42501" ? refuse("Seuls les membres de la discussion rejoignent cette réunion.") : failed("open a planned meeting", error ?? { message: "No meeting" });
  if (await settleIfGone(meeting)) {
    ({ data: meeting, error } = await start());
    if (error || !meeting) return failed("open a planned meeting", error ?? { message: "No meeting" });
  }
  try {
    await openRoom(meeting.room);
  } catch (err) {
    console.error("Failed to open a meeting room:", err);
    return refuse("Impossible d’ouvrir la réunion pour le moment.");
  }
  return ok({ id: meeting.id });
}

export interface MeetingListItem {
  key: string;
  conversationId: number;
  /** A planned meeting's title; null for a call started from the conversation. */
  title: string | null;
  start: string;
  end: string | null;
  state: "live" | "upcoming" | "past";
  /** How many came in (past meetings). */
  people: number;
  /** The meeting itself (live or past); null for a planned occurrence not held yet. */
  meetingId: number | null;
  /** A planned occurrence (upcoming). */
  plan: { eventId: number; occurrence: string } | null;
}

/** The « Réunions » list: meetings going on, planned ones of the next 60 days, those of the last 30. */
export async function myMeetings() {
  const denied = await deny("messages.use");
  if (denied) return denied;
  const supabase = await db();
  const now = Date.now();
  const from = new Date(now).toISOString();
  const to = new Date(now + 60 * DAY_MS).toISOString();
  const [planned, held] = await Promise.all([
    supabase
      .from("calendar_events")
      .select("id, conversation_id, title, starts_at, ends_at, recurrence, exceptions:calendar_event_exceptions(occurrence_start)")
      .eq("layer", "meeting")
      .lt("starts_at", to)
      .or(`recurrence.not.is.null,ends_at.gt."${from}"`),
    supabase
      .from("meetings")
      .select("id, conversation_id, started_at, ended_at, people:meeting_people(staff_id), event:calendar_events(title)")
      .gte("started_at", new Date(now - 30 * DAY_MS).toISOString())
      .order("started_at", { ascending: false })
      .limit(50),
  ]);
  if (planned.error) return failed("list planned meetings", planned.error);
  if (held.error) return failed("list meetings", held.error);

  type Planned = { id: number; conversation_id: number; title: string; starts_at: string; ends_at: string; recurrence: Recurrence | null; exceptions: { occurrence_start: string }[] };
  const upcoming: MeetingListItem[] = (planned.data as unknown as Planned[])
    .flatMap((e) =>
      expandOccurrences(e, e.exceptions.map((x) => x.occurrence_start), from, to).map((o) => ({
        key: `p${e.id}@${o.start}`,
        conversationId: e.conversation_id,
        title: e.title,
        start: o.start,
        end: o.end,
        state: "upcoming" as const,
        people: 0,
        meetingId: null,
        plan: { eventId: e.id, occurrence: o.start },
      }))
    )
    .sort((a, b) => a.start.localeCompare(b.start))
    .slice(0, 30);
  type Held = { id: number; conversation_id: number; started_at: string; ended_at: string | null; people: { staff_id: number }[]; event: { title: string } | null };
  const meetings: MeetingListItem[] = (held.data as unknown as Held[]).map((m) => ({
    key: `m${m.id}`,
    conversationId: m.conversation_id,
    title: m.event?.title ?? null,
    start: m.started_at,
    end: m.ended_at,
    state: m.ended_at ? ("past" as const) : ("live" as const),
    people: m.people.length,
    meetingId: m.id,
    plan: null,
  }));
  return ok([...meetings.filter((m) => m.state === "live"), ...upcoming, ...meetings.filter((m) => m.state === "past")]);
}
