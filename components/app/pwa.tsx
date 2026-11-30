"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { SerwistProvider, useSerwist } from "@serwist/turbopack/react";

/**
 * Registers the service worker (app/sw.ts, served at /serwist/sw.js) and installs
 * new versions without asking.
 *
 * - Production only: in development the worker would cache dev bundles.
 * - cacheOnNavigation off: visited pages hold signed-in data and must not be cached.
 * - reloadOnOnline off: a forced reload would wipe half-filled forms; the portals
 *   refetch their data on reconnect instead (useRealtimeRefresh).
 * - updateViaCache "none": the browser always revalidates the worker script.
 */
export function PwaProvider({ children }: { children: ReactNode }) {
  return (
    <SerwistProvider
      swUrl="/serwist/sw.js"
      disable={process.env.NODE_ENV !== "production"}
      cacheOnNavigation={false}
      reloadOnOnline={false}
      options={{ scope: "/", type: "classic", updateViaCache: "none" }}
    >
      {children}
      <SilentUpdates />
    </SerwistProvider>
  );
}

/** A new version found this soon after the page loaded is installed at once. */
const JUST_OPENED_MS = 10_000;
/** An app left open looks for a new version this often, and each time it comes back to the front. */
const CHECK_EVERY_MS = 60 * 60 * 1000;

/**
 * Installs a new version with no message. Switching version means reloading the
 * page, so it happens only when nothing can be lost:
 *
 * - the app was just opened;
 * - the app is in the background, nothing was typed on this page and no sheet is open;
 * - the person moves to another page (what was on the previous one is gone anyway).
 *
 * Never while offline: the reload would land on the offline page. The worker keeps
 * `skipWaiting: false` so that this component, not the worker, picks the moment.
 */
function SilentUpdates() {
  const { serwist } = useSerwist();
  const pathname = usePathname();
  const onNavigation = useRef<() => void>(() => {});
  const firstPath = useRef(true);

  useEffect(() => {
    if (!serwist || !("serviceWorker" in navigator)) return;
    const openedAt = Date.now();
    const hadController = navigator.serviceWorker.controller !== null;
    let pending = false; // a new version is ready, or already took over from another tab
    let typed = false; // something was typed since this page was opened
    let applying = false;

    const reload = () => window.location.reload();

    const apply = () => {
      if (applying) return;
      applying = true;
      navigator.serviceWorker
        .getRegistration()
        .then((registration) => {
          if (!registration?.waiting) return reload(); // another tab already switched
          navigator.serviceWorker.addEventListener("controllerchange", reload, { once: true });
          serwist.messageSkipWaiting();
        })
        .catch(reload);
    };

    const consider = (navigated = false) => {
      if (!pending || applying || !navigator.onLine) return;
      const nothingToLose = !typed && !document.querySelector('[role="dialog"]');
      const justOpened = Date.now() - openedAt < JUST_OPENED_MS;
      if (navigated || (nothingToLose && (document.hidden || justOpened))) apply();
    };

    const check = () => {
      if (navigator.onLine) serwist.update().catch(() => {});
    };

    const onWaiting = () => {
      pending = true;
      consider();
    };
    // Another tab switched version: this page now runs old code against the new worker.
    const onControllerChange = () => {
      if (!hadController || applying) return;
      pending = true;
      consider();
    };
    const onInput = () => {
      typed = true;
    };
    const onVisibility = () => {
      if (document.hidden) consider();
      else check();
    };

    onNavigation.current = () => {
      typed = false;
      consider(true);
    };

    serwist.addEventListener("waiting", onWaiting);
    navigator.serviceWorker.addEventListener("controllerchange", onControllerChange);
    document.addEventListener("input", onInput, true);
    document.addEventListener("visibilitychange", onVisibility);
    const timer = window.setInterval(() => {
      if (!document.hidden) check();
    }, CHECK_EVERY_MS);

    return () => {
      onNavigation.current = () => {};
      serwist.removeEventListener("waiting", onWaiting);
      navigator.serviceWorker.removeEventListener("controllerchange", onControllerChange);
      document.removeEventListener("input", onInput, true);
      document.removeEventListener("visibilitychange", onVisibility);
      window.clearInterval(timer);
    };
  }, [serwist]);

  useEffect(() => {
    if (firstPath.current) {
      firstPath.current = false;
      return;
    }
    onNavigation.current();
  }, [pathname]);

  return null;
}
