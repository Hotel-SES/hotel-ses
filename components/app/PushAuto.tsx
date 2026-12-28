"use client";

import { useEffect } from "react";
import { useFlash } from "@/components/app/notice";
import { enablePush, offByHand, pushState, registerDevice } from "@/components/app/push";

/**
 * Alerts on by default, as far as browsers allow: they need the person's « Autoriser »
 * once per device. Already allowed: the device is registered for whoever is signed in.
 * Not asked yet: the browser's own prompt opens on the first tap in the app (Safari and
 * Firefox only ask on a tap). Refused, or switched off in Paramètres: nothing more.
 */
export function PushAuto() {
  const flash = useFlash();

  useEffect(() => {
    let cancelled = false;
    const ask = () => {
      window.removeEventListener("pointerdown", ask, true);
      window.removeEventListener("keydown", ask, true);
      void enablePush()
        .then((state) => state === "on" && flash("success", "Les alertes sont activées sur cet appareil."))
        .catch((error) => console.error("Failed to enable push alerts:", error));
    };
    (async () => {
      if (offByHand()) return;
      const state = await pushState();
      if (cancelled) return;
      if (Notification.permission === "granted" && (state === "on" || state === "off")) {
        const res = await registerDevice();
        if (!res.success) console.error("Failed to register for push alerts:", res.error);
      } else if (state === "off" && Notification.permission === "default") {
        window.addEventListener("pointerdown", ask, true);
        window.addEventListener("keydown", ask, true);
      }
    })().catch((error) => console.error("Failed to check push alerts:", error));
    return () => {
      cancelled = true;
      window.removeEventListener("pointerdown", ask, true);
      window.removeEventListener("keydown", ask, true);
    };
  }, [flash]);

  return null;
}
