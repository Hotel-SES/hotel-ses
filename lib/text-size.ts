"use client";

import { useSyncExternalStore } from "react";
import { TEXT_SIZE_STORAGE_KEY } from "@/lib/theme-script";

/**
 * Text size preference, per device: "normal" (default), "large", "xlarge". Applied as
 * `data-text-size` on <html>, which scales the root font size (globals.css), so every
 * rem-based size grows together. First paint: THEME_INIT_SCRIPT (lib/theme-script).
 */

export type TextSize = "normal" | "large" | "xlarge";

const CHANGE_EVENT = "ses-text-size-change";

export const TEXT_SIZE_OPTIONS: readonly { value: TextSize; label: string }[] = [
  { value: "normal", label: "Normal" },
  { value: "large", label: "Grand" },
  { value: "xlarge", label: "Très grand" },
];

function readTextSize(): TextSize {
  try {
    const v = localStorage.getItem(TEXT_SIZE_STORAGE_KEY);
    return v === "large" || v === "xlarge" ? v : "normal";
  } catch {
    return "normal";
  }
}

export function setTextSize(size: TextSize): void {
  try {
    if (size === "normal") localStorage.removeItem(TEXT_SIZE_STORAGE_KEY);
    else localStorage.setItem(TEXT_SIZE_STORAGE_KEY, size);
  } catch {
    // storage blocked: still apply for this page
  }
  if (size === "normal") document.documentElement.removeAttribute("data-text-size");
  else document.documentElement.setAttribute("data-text-size", size);
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

const subscribe = (onChange: () => void) => {
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => window.removeEventListener(CHANGE_EVENT, onChange);
};

export function useTextSize(): TextSize {
  return useSyncExternalStore(subscribe, readTextSize, () => "normal");
}
