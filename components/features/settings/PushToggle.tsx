"use client";

import { useEffect, useState } from "react";
import { BellOff, BellRing } from "lucide-react";
import { Button } from "@/components/ui/button";
import { isStandaloneApp } from "@/components/app/InstallCard";
import { useFlash } from "@/components/app/notice";
import { removePushSubscription, savePushSubscription } from "@/app/notification-actions";

const PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? "";

/** The key as the browser wants it: bytes, from its URL-safe base64 text. */
function keyBytes(base64: string): Uint8Array<ArrayBuffer> {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

type State =
  | "checking"
  | "unsupported" // this browser cannot receive alerts
  | "install-first" // iPhone / iPad: only once the app is on the Home Screen
  | "not-configured" // the hotel's key pair is not set on this server
  | "blocked" // the person refused alerts for this site in the browser
  | "off"
  | "on";

/**
 * Alerts on this device (web push): asked for on a tap, never on page load. On an
 * iPhone they exist only for the app added to the Home Screen (iOS 16.4 and later).
 */
export function PushToggle() {
  const flash = useFlash();
  const [state, setState] = useState<State>("checking");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const supported = "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;
      const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
      let next: State;
      if (!supported) next = ios && !isStandaloneApp() ? "install-first" : "unsupported";
      else if (!PUBLIC_KEY) next = "not-configured";
      else if (Notification.permission === "denied") next = "blocked";
      else {
        const registration = await navigator.serviceWorker.getRegistration();
        next = (await registration?.pushManager.getSubscription()) ? "on" : "off";
      }
      if (!cancelled) setState(next);
    })().catch(() => !cancelled && setState("unsupported"));
    return () => {
      cancelled = true;
    };
  }, []);

  const enable = async () => {
    setBusy(true);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "blocked" : "off");
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(PUBLIC_KEY) });
      const res = await savePushSubscription(subscription.toJSON(), navigator.userAgent);
      if (!res.success) {
        await subscription.unsubscribe();
        flash("danger", res.error || "Impossible d’activer les alertes.");
        return;
      }
      setState("on");
      flash("success", "Les alertes sont activées sur cet appareil.");
    } catch (err) {
      console.error("Failed to enable push alerts:", err);
      flash("danger", "Impossible d’activer les alertes sur cet appareil.");
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setBusy(true);
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await removePushSubscription(subscription.endpoint);
        await subscription.unsubscribe();
      }
      setState("off");
      flash("success", "Les alertes sont désactivées sur cet appareil.");
    } catch (err) {
      console.error("Failed to disable push alerts:", err);
      flash("danger", "Impossible de désactiver les alertes.");
    } finally {
      setBusy(false);
    }
  };

  if (state === "checking") return <span className="text-sm text-fg-muted">Vérification…</span>;
  if (state === "on")
    return (
      <Button variant="outline" size="touch" onClick={disable} isLoading={busy} loadingText="Désactivation" leftIcon={<BellOff className="size-4" aria-hidden />}>
        Désactiver sur cet appareil
      </Button>
    );
  if (state === "off")
    return (
      <Button variant="primary" size="touch" onClick={enable} isLoading={busy} loadingText="Activation" leftIcon={<BellRing className="size-4" aria-hidden />}>
        Activer sur cet appareil
      </Button>
    );
  return (
    <p className="text-sm text-fg-muted">
      {state === "install-first" && "Sur iPhone et iPad, les alertes fonctionnent une fois l’application ajoutée à l’écran d’accueil (iOS 16.4 ou plus récent) : Partager, puis « Sur l’écran d’accueil »."}
      {state === "unsupported" && "Ce navigateur ne permet pas les alertes. Les notifications restent visibles dans l’application, sous la cloche."}
      {state === "not-configured" && "Les alertes ne sont pas encore configurées sur ce serveur. Les notifications restent visibles dans l’application, sous la cloche."}
      {state === "blocked" && "Les alertes sont bloquées pour ce site dans les réglages du navigateur. Autorisez-les là, puis revenez ici."}
    </p>
  );
}
