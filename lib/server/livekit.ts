import "server-only";
import { AccessToken, RoomServiceClient, WebhookReceiver, type WebhookEvent } from "livekit-server-sdk";

/** LiveKit's address and key pair (.env.local and the host's environment), or null when meetings are not set up. */
function config() {
  const url = process.env.LIVEKIT_URL;
  const key = process.env.LIVEKIT_API_KEY;
  const secret = process.env.LIVEKIT_API_SECRET;
  return url && key && secret ? { url, key, secret } : null;
}

export const meetingsReady = () => config() !== null;

const rooms = () => {
  const c = config();
  // the server API speaks https where the browser speaks wss
  return c ? new RoomServiceClient(c.url.replace(/^ws/, "http"), c.key, c.secret) : null;
};

/**
 * A pass into one LiveKit room for one person, signed with the secret (which never
 * reaches the browser). Short-lived: it only needs to last until they are in.
 */
export async function meetingPass(room: string, identity: string, name: string, username: string): Promise<{ url: string; token: string } | null> {
  const c = config();
  if (!c) return null;
  // the username shows each person's photo in the call
  const at = new AccessToken(c.key, c.secret, { identity, name, metadata: JSON.stringify({ username }), ttl: "10m" });
  at.addGrant({ room, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true });
  return { url: c.url, token: await at.toJwt() };
}

/**
 * Opens a meeting's room (or finds it open). It closes by itself two minutes after
 * opening if nobody came, and 15 s after the last person left: LiveKit then sends
 * room_finished (app/api/livekit/route.ts).
 */
export async function openRoom(room: string): Promise<void> {
  await rooms()?.createRoom({ name: room, emptyTimeout: 120, departureTimeout: 15 });
}

/** Whether the room is still open on LiveKit (false once closed or never opened). */
export async function roomIsOpen(room: string): Promise<boolean> {
  const service = rooms();
  if (!service) return false;
  return (await service.listRooms([room])).length > 0;
}

/** Who is in the room now: their identities (the auth user id each pass carries). */
export async function roomPeople(room: string): Promise<string[]> {
  const service = rooms();
  if (!service) return [];
  try {
    return (await service.listParticipants(room)).map((p) => p.identity);
  } catch {
    // a closed room has nobody in it
    return [];
  }
}

/** Takes one person out of these rooms now (their pass only checks the way in). */
export async function removeFromRooms(rooms_: readonly string[], identity: string): Promise<void> {
  const service = rooms();
  if (!service) return;
  // not in that room: nothing to do
  await Promise.allSettled(rooms_.map((room) => service.removeParticipant(room, identity)));
}

export async function closeRoom(room: string): Promise<void> {
  try {
    await rooms()?.deleteRoom(room);
  } catch {
    // already closed
  }
}

/** A webhook from LiveKit, checked against our key pair; null when the signature does not match. */
export async function webhookEvent(body: string, authorization: string | null): Promise<WebhookEvent | null> {
  const c = config();
  if (!c || !authorization) return null;
  try {
    return await new WebhookReceiver(c.key, c.secret).receive(body, authorization);
  } catch {
    return null;
  }
}
