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

export const isIOS = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);

const subscribe = (notify: () => void) => {
  listeners.add(notify);
  return () => void listeners.delete(notify);
};
const current = () => installState({ installed: installed || isStandaloneApp(), ios: isIOS(), offered: offer !== null, declined });

export const useInstallState = () => useSyncExternalStore<InstallState>(subscribe, current, () => "none");

export async function installApp(): Promise<boolean> {
  const used = offer;
  if (!used) return false;
  await used.prompt();
  const accepted = (await used.userChoice).outcome === "accepted";
  if (offer === used) offer = null;
  if (accepted) installed = true;
  else declined = true;
  changed();
  return accepted;
}
