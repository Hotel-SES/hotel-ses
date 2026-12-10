"use client";

import { isStandaloneApp } from "@/components/app/InstallCard";
import { removePushSubscription, savePushSubscription } from "@/app/notification-actions";

const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";
// set when alerts were switched off by hand on this device: they stay off until switched on again
const OFF_KEY = "push-off-by-hand";

const store = (on: boolean) => {
  try {
    if (on) localStorage.removeItem(OFF_KEY);
    else localStorage.setItem(OFF_KEY, "1");
  } catch {
    // private mode: nothing remembered
  }
};

/** True when alerts were switched off by hand on this device (Paramètres). */
export function offByHand(): boolean {
  try {
    return localStorage.getItem(OFF_KEY) === "1";
  } catch {
    return false;
  }
}

/** The key as the browser wants it: bytes, from its URL-safe base64 text. */
function keyBytes(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

/** The browser's push service refused to sign this device up. */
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

/** Brave turns its push service off by default (its privacy settings turn it on). */
export const isBrave = () => typeof navigator !== "undefined" && "brave" in navigator;

export type PushState =
  | "unsupported" // this browser cannot receive alerts
  | "install-first" // iPhone / iPad: only once the app is on the Home Screen
  | "not-configured" // the hotel's key pair is not set on this server
  | "blocked" // the person refused alerts for this site in the browser
  | "service-off" // the browser's push service refused (Brave: off until its Google push option is on)
  | "off"
  | "on";

/** Where alerts stand on this device. */
export async function pushState(): Promise<PushState> {
  const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
  const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  if (!supported) return ios && !isStandaloneApp() ? "install-first" : "unsupported";
  if (!PUBLIC_KEY) return "not-configured";
  if (Notification.permission === "denied") return "blocked";
  const registration = await navigator.serviceWorker.getRegistration();
  return (await registration?.pushManager.getSubscription()) ? "on" : "off";
}

/**
 * Registers this device for the signed-in person, once the browser allows alerts.
 * Saved again each time: a shared device follows whoever is signed in.
 */
export async function registerDevice(): Promise<{ success: boolean; error?: string }> {
  const registration = await navigator.serviceWorker.ready;
  const key = keyBytes(PUBLIC_KEY);
  let subscription = await registration.pushManager.getSubscription();
  // signed up under an older key pair: the server can no longer reach it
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

/** The browser's own prompt, then the device's registration. */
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
