"use server";

import { ok, refuse } from "@/lib/server/actions-kit";
import { meetingPass } from "@/lib/server/livekit";
import { deny, getOwnStaff, getSession } from "@/lib/server/session";

/** The test room of /meetings/test, the same for everyone. */
const TEST_ROOM = "essai";

/** A pass into the test room: anyone who may use Messages. */
export async function joinTestMeeting() {
  const denied = await deny("messages.use");
  if (denied) return denied;
  const [session, staff] = await Promise.all([getSession(), getOwnStaff()]);
  if (!session) return refuse("Connectez-vous d’abord.");
  try {
    const pass = await meetingPass(TEST_ROOM, session.userId, staff?.fullName ?? session.displayName);
    return pass ? ok(pass) : refuse("Les réunions ne sont pas encore configurées sur ce serveur.");
  } catch (error) {
    console.error("Failed to sign a meeting pass:", error);
    return refuse("Impossible d’ouvrir la réunion pour le moment.");
  }
}
