"use client";

import { useSyncExternalStore } from "react";
import { LIGHT_QUERY, THEME_STORAGE_KEY } from "@/lib/theme-script";

export const PRINTING = "data-printing";

export type ThemePreference = "system" | "light" | "dark";

const CHANGE_EVENT = "ses-theme-change";

export const THEME_OPTIONS: readonly { value: ThemePreference; label: string }[] = [
  { value: "system", label: "Système" },
  { value: "light", label: "Clair" },
  { value: "dark", label: "Sombre" },
];

function readPreference(): ThemePreference {
  try {
    const p = localStorage.getItem(THEME_STORAGE_KEY);
    return p === "light" || p === "dark" ? p : "system";
  } catch {
    return "system";
  }
}

const resolve = (p: ThemePreference): "light" | "dark" =>
  p === "system" ? (window.matchMedia(LIGHT_QUERY).matches ? "light" : "dark") : p;

export const resolvedTheme = () => resolve(readPreference());

function apply(): void {
  document.documentElement.setAttribute("data-theme", resolvedTheme());
}

export function setThemePreference(p: ThemePreference): void {
  try {
    if (p === "system") localStorage.removeItem(THEME_STORAGE_KEY);
    else localStorage.setItem(THEME_STORAGE_KEY, p);
  } catch {
  }
  apply();
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

export function watchTheme(): () => void {
  const mql = window.matchMedia(LIGHT_QUERY);
  const onStorage = (e: StorageEvent) => {
    if (e.key !== THEME_STORAGE_KEY && e.key !== null) return;
    apply();
    window.dispatchEvent(new Event(CHANGE_EVENT));
  };
  mql.addEventListener("change", apply);
  window.addEventListener("storage", onStorage);
  return () => {
    mql.removeEventListener("change", apply);
    window.removeEventListener("storage", onStorage);
  };
}

const subscribe = (onChange: () => void) => {
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => window.removeEventListener(CHANGE_EVENT, onChange);
};

export function useThemePreference(): ThemePreference {
  return useSyncExternalStore(subscribe, readPreference, () => "system");
}
