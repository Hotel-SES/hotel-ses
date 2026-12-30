import { createHmac } from "node:crypto";
import { isIPv6 } from "node:net";

function network(address: string): string {
  if (!isIPv6(address)) return address;
  const mapped = address.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/i);
  if (mapped) return mapped[1];
  const [head, tail] = address.toLowerCase().split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = tail === undefined ? left : [...left, ...Array<string>(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right];
  return groups.slice(0, 4).map((g) => g.replace(/^0+(?=.)/, "")).join(":");
}

export function senderKey(forwardedFor: string | null, secret: string): string | null {
  const address = forwardedFor?.split(",")[0].trim();
  return address ? createHmac("sha256", secret).update(network(address)).digest("hex") : null;
}
