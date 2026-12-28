"use client";

import { isIOS, isStandaloneApp } from "@/components/app/install";
import { removePushSubscription, savePushSubscription } from "@/app/notification-actions";

const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";
const OFF_KEY = "push-off-by-hand";

const store = (on: boolean) => {
  try {
    if (on) localStorage.removeItem(OFF_KEY);
    else localStorage.setItem(OFF_KEY, "1");
  } catch {
  }
};

export function offByHand(): boolean {
  try {
    return localStorage.getItem(OFF_KEY) === "1";
  } catch {
    return false;
  }
}

function keyBytes(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

export class PushServiceOff extends Error {
  constructor() {
    super("push service refused the subscription");
  }
}

function sameBytes(a: ArrayBuffer | null, b: Uint8Array): boolean {
  if (!a || a.byteLength !== b.length) return false;
  const view = new Uint8Array(a);
  return view.every((byte, i) => byte === b[i]);
}

export const isBrave = () => typeof navigator !== "undefined" && "brave" in navigator;

export type PushState =
  | "unsupported"
  | "install-first"
  | "not-configured"
  | "blocked"
  | "service-off"
  | "off"
  | "on";

export async function pushState(): Promise<PushState> {
  const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  if (!supported) return isIOS() && !isStandaloneApp() ? "install-first" : "unsupported";
  if (!PUBLIC_KEY) return "not-configured";
  if (Notification.permission === "denied") return "blocked";
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ? "on" : "off";
}

export async function registerDevice(): Promise<{ success: boolean; error?: string }> {
  const registration = await navigator.serviceWorker.ready;
  const key = keyBytes(PUBLIC_KEY);
  let subscription = await registration.pushManager.getSubscription();
  if (subscription && !sameBytes(subscription.options.applicationServerKey, key)) {
    await subscription.unsubscribe();
    subscription = null;
  }
  if (!subscription) {
    try {
      subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") throw new PushServiceOff();
      throw err;
    }
  }
  const res = await savePushSubscription(subscription.toJSON(), navigator.userAgent);
  if (!res.success) await subscription.unsubscribe();
  return res;
}

export async function enablePush(): Promise<PushState> {
  const permission = await Notification.requestPermission();
  if (permission !== "granted") return permission === "denied" ? "blocked" : "off";
  const res = await registerDevice();
  if (!res.success) throw new Error(res.error || "push subscription refused");
  store(true);
  return "on";
}

export async function disablePush(): Promise<void> {
  const registration = await navigator.serviceWorker.getRegistration();
  const subscription = await registration?.pushManager.getSubscription();
  if (subscription) {
    await removePushSubscription(subscription.endpoint);
    await subscription.unsubscribe();
  }
  store(false);
}
