"use client";

import { useSyncExternalStore } from "react";
import { installState, type InstallState } from "@/lib/install";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

let offer: BeforeInstallPromptEvent | null = null;
let installed = false;
let declined = false;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((notify) => notify());

// at module level: the browser offers once per page load, before Paramètres is opened
if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    offer = e as BeforeInstallPromptEvent;
    changed();
  });
  window.addEventListener("appinstalled", () => {
    installed = true;
    changed();
  });
}

export function isStandaloneApp(): boolean {
  return (
    window.matchMedia("(display-mode: standalone)").matches ||
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true
  );
}

/** iPhone or iPad; an iPad says it is a Mac, with a touch screen. */
export const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => void listeners.delete(notify);
};
const current = () => installState({ installed: installed || isStandaloneApp(), ios: isIOS(), offered: offer !== null, declined });

/** How this device can install the app; "none" on the server. */
export const useInstallState = () => useSyncExternalStore<InstallState>(subscribe, current, () => "none");

/** Opens the browser's install prompt; true once accepted. */
export async function installApp(): Promise<boolean> {
  const used = offer;
  if (!used) return false;
  await used.prompt();
  const accepted = (await used.userChoice).outcome === "accepted";
  // a prompt works once; the browser may already have sent a new one
  if (offer === used) offer = null;
  if (accepted) installed = true;
  else declined = true;
  changed();
  return accepted;
}
