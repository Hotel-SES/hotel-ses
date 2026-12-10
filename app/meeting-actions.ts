"use server";

import { db, failed, ok, refuse } from "@/lib/server/actions-kit";
import { closeRoom, meetingPass, meetingsReady, openRoom, roomIsOpen, roomPeople } from "@/lib/server/livekit";
import { notify } from "@/lib/server/notify";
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
