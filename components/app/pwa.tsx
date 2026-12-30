"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import { GUEST_PATH } from "@/lib/checkin";
import { SerwistProvider, useSerwist } from "@serwist/turbopack/react";

export function PwaProvider({ children }: { children: ReactNode }) {
  const guest = usePathname().startsWith(GUEST_PATH);
  return (
    <SerwistProvider
      swUrl="/serwist/sw.js"
      disable={process.env.NODE_ENV !== "production" || guest}
      cacheOnNavigation={false}
      reloadOnOnline={false}
      options={{ scope: "/", type: "classic", updateViaCache: "none" }}
    >
      {children}
      <SilentUpdates />
    </SerwistProvider>
  );
}

const JUST_OPENED_MS = 10_000;
const CHECK_EVERY_MS = 60 * 60 * 1000;

function SilentUpdates() {
  const { serwist } = useSerwist();
  const pathname = usePathname();
  const onNavigation = useRef<() => void>(() => {});
  const firstPath = useRef(true);

  useEffect(() => {
    if (!serwist || !("serviceWorker" in navigator)) return;
    const openedAt = Date.now();
    const hadController = navigator.serviceWorker.controller !== null;
    let pending = false;
    let typed = false;
    let applying = false;

    const reload = () => window.location.reload();

    const apply = () => {
      if (applying) return;
      applying = true;
      navigator.serviceWorker
        .getRegistration()
        .then((registration) => {
          if (!registration?.waiting) return reload();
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
