/// <reference lib="webworker" />
/**
 * Maho service worker (Serwist), bundled and served by app/serwist/[path]/route.ts.
 *
 * Rules: operational data must never be stale.
 * - Precache (cache-first, replaced on every deploy): build JS/CSS/fonts, icons, the
 *   logo and the static /offline page. These hold no user data.
 * - Page navigations: network only. If the network is down, show /offline instead of
 *   the browser's error page (installed apps have no reload button).
 * - Everything else (RSC payloads, server actions, Supabase REST + realtime): not
 *   intercepted at all, so it always goes to the network.
 * - New versions wait until the page picks a moment to switch (components/app/pwa.tsx): no prompt.
 * - Phone alerts (web push) are shown here, and open their page when tapped.
 */
import type { PrecacheEntry, SerwistGlobalConfig } from "serwist";
import { NetworkOnly, Serwist } from "serwist";
import { APP_NAME } from "../lib/brand";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
    // injected at build time by createSerwistRoute
    __SW_MANIFEST: (PrecacheEntry | string)[] | undefined;
  }
}

declare const self: ServiceWorkerGlobalScope;

const serwist = new Serwist({
  precacheEntries: self.__SW_MANIFEST,
  precacheOptions: { cleanupOutdatedCaches: true },
  skipWaiting: false,
  clientsClaim: true,
  navigationPreload: true,
  runtimeCaching: [
    {
      matcher: ({ request, sameOrigin }) => sameOrigin && request.mode === "navigate",
      handler: new NetworkOnly(),
    },
  ],
  fallbacks: {
    entries: [
      {
        url: "/offline",
        matcher: ({ request }) => request.destination === "document",
      },
    ],
  },
});

serwist.addEventListeners();

// Phone alerts (web push). The server sends { title, body, link, tag? }; the link is a
// page of the app. Tapping the alert brings an open window to that page, or opens one.
// An alert with a tag replaces the one with the same tag still on screen, without
// ringing again: that is how a « résolue » alert becomes « rouverte » after an undo.
self.addEventListener("push", (event) => {
  let data: { title?: string; body?: string; link?: string; tag?: string; ring?: boolean } = {};
  try {
    data = event.data?.json() ?? {};
  } catch {
    data = { title: event.data?.text() };
  }
  const link = typeof data.link === "string" && /^\/(?!\/)/.test(data.link) ? data.link : "/";
  event.waitUntil(
    (async () => {
      // an incoming meeting on a device where the app is on screen: its ring is already there
      if (data.ring === true) {
        const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
        if (windows.some((w) => (w as WindowClient).visibilityState === "visible")) return;
      }
      await self.registration.showNotification(data.title || APP_NAME, {
        body: data.body || undefined,
        icon: "/icons/icon-192x192.png",
        badge: "/icons/icon-128x128.png",
        data: { link },
        ...(typeof data.tag === "string" && data.tag ? { tag: data.tag } : {}),
        // an incoming meeting stays until answered and buzzes like a call
        ...(data.ring === true ? { requireInteraction: true, renotify: true, vibrate: [400, 200, 400, 200, 400] } : {}),
      } as NotificationOptions);
    })()
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const link = (event.notification.data as { link?: string } | undefined)?.link ?? "/";
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (windows) => {
      const open = windows.find((client) => "focus" in client);
      if (open) {
        await open.focus();
        if ("navigate" in open) await open.navigate(link).catch(() => undefined);
        return;
      }
      await self.clients.openWindow(link);
    })
  );
});

// One-time cleanup of the previous hand-written worker's caches ("hotel-ses-v6", ...),
// which stored signed-in pages.
self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("hotel-ses-")).map((k) => caches.delete(k))))
  );
});
