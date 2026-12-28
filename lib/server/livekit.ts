import "server-only";
import { AccessToken, RoomServiceClient, WebhookReceiver, type WebhookEvent } from "livekit-server-sdk";

function config() {
  const url = process.env.LIVEKIT_URL;
  const key = process.env.LIVEKIT_API_KEY;
  const secret = process.env.LIVEKIT_API_SECRET;
  return url && key && secret ? { url, key, secret } : null;
}

export const meetingsReady = () => config() !== null;

const rooms = () => {
  const c = config();
  return c ? new RoomServiceClient(c.url.replace(/^ws/, "http"), c.key, c.secret) : null;
};

export async function meetingPass(room: string, identity: string, name: string, username: string): Promise<{ url: string; token: string } | null> {
  const c = config();
  if (!c) return null;
  const at = new AccessToken(c.key, c.secret, { identity, name, metadata: JSON.stringify({ username }), ttl: "10m" });
  at.addGrant({ room, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true });
  return { url: c.url, token: await at.toJwt() };
}

export async function openRoom(room: string): Promise<void> {
  await rooms()?.createRoom({ name: room, emptyTimeout: 120, departureTimeout: 15 });
}

export async function roomIsOpen(room: string): Promise<boolean> {
  const service = rooms();
  if (!service) return false;
  return (await service.listRooms([room])).length > 0;
}

export async function roomPeople(room: string): Promise<string[]> {
  const service = rooms();
  if (!service) return [];
  try {
    return (await service.listParticipants(room)).map((p) => p.identity);
  } catch {
    return [];
  }
}

export async function removeFromRooms(rooms_: readonly string[], identity: string): Promise<void> {
  const service = rooms();
  if (!service) return;
  await Promise.allSettled(rooms_.map((room) => service.removeParticipant(room, identity)));
}

export async function closeRoom(room: string): Promise<void> {
  try {
    await rooms()?.deleteRoom(room);
  } catch {
  }
}

export async function webhookEvent(body: string, authorization: string | null): Promise<WebhookEvent | null> {
  const c = config();
  if (!c || !authorization) return null;
  try {
    return await new WebhookReceiver(c.key, c.secret).receive(body, authorization);
  } catch {
    return null;
  }
}
