import "server-only";
import { AccessToken } from "livekit-server-sdk";

/** LiveKit's address and key pair (.env.local and the host's environment), or null when meetings are not set up. */
function config() {
  const url = process.env.LIVEKIT_URL;
  const key = process.env.LIVEKIT_API_KEY;
  const secret = process.env.LIVEKIT_API_SECRET;
  return url && key && secret ? { url, key, secret } : null;
}

/**
 * A pass into one LiveKit room for one person, signed with the secret (which never
 * reaches the browser). Short-lived: it only needs to last until they are in.
 */
export async function meetingPass(room: string, identity: string, name: string): Promise<{ url: string; token: string } | null> {
  const c = config();
  if (!c) return null;
  const at = new AccessToken(c.key, c.secret, { identity, name, ttl: "10m" });
  at.addGrant({ room, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true });
  return { url: c.url, token: await at.toJwt() };
}
