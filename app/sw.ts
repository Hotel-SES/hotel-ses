/// <reference lib="webworker" />
import type { PrecacheEntry, SerwistGlobalConfig } from "serwist";
import { NetworkOnly, Serwist } from "serwist";
import { APP_NAME } from "../lib/brand";

declare global {
  interface WorkerGlobalScope extends SerwistGlobalConfig {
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
      if (data.ring === true) {
        const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
        if (windows.some((w) => (w as WindowClient).visibilityState === "visible")) return;
      }
      await self.registration.showNotification(data.title || APP_NAME, {
        body: data.body || undefined,
        icon: "/brand/icon-192.png",
        badge: "/brand/icon-128.png",
        data: { link },
        ...(typeof data.tag === "string" && data.tag ? { tag: data.tag } : {}),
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

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) => Promise.all(keys.filter((k) => k.startsWith("hotel-ses-")).map((k) => caches.delete(k))))
  );
});
