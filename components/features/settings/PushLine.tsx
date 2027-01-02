"use client";

import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Skeleton, SkeletonText } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { Line } from "@/components/features/PageParts";
import { ToneBadge } from "@/components/features/StatusBadges";
import { useFlash } from "@/components/app/notice";
import { PushServiceOff, disablePush, enablePush, isBrave, pushState, type PushState } from "@/components/app/push";

type State = "checking" | PushState;

export function PushLine() {
  const flash = useFlash();
  const [state, setState] = useState<State>("checking");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let cancelled = false;
    pushState()
      .then((next) => !cancelled && setState(next))
      .catch(() => !cancelled && setState("unsupported"));
    return () => {
      cancelled = true;
    };
  }, []);

  const enable = async () => {
    setBusy(true);
    try {
      const next = await enablePush();
      setState(next);
      if (next !== "on") return;
      flash("success", "Les alertes sont activées sur cet appareil.");
    } catch (err) {
      if (err instanceof PushServiceOff) return setState("service-off");
      console.error("Failed to enable push alerts:", err);
      flash("danger", "Impossible d’activer les alertes sur cet appareil.");
    } finally {
      setBusy(false);
    }
  };

  const disable = async () => {
    setBusy(true);
    try {
      await disablePush();
      setState("off");
      flash("success", "Les alertes sont désactivées sur cet appareil.");
    } catch (err) {
      console.error("Failed to disable push alerts:", err);
      flash("danger", "Impossible de désactiver les alertes.");
    } finally {
      setBusy(false);
    }
  };

  const toggle = state === "on" || state === "off";
  return (
    <Line
      title="Alertes"
      detail={state === "checking" ? <SkeletonText className="w-60" /> : state === "service-off" && isBrave() ? BRAVE_HELP : DETAIL[state]}
      trailing={
        toggle ? (
          <Switch aria-label="Alertes sur cet appareil" checked={state === "on"} disabled={busy} onCheckedChange={(on) => void (on ? enable() : disable())} />
        ) : state === "service-off" ? (
          <Button variant="outline" size="touch" onClick={enable} isLoading={busy} loadingText="Activation">
            Réessayer
          </Button>
        ) : state === "blocked" ? (
          <ToneBadge tone="danger" dot={false}>
            À autoriser
          </ToneBadge>
        ) : state === "checking" ? (
          <span className="grid h-11 place-items-center px-1">
            <Skeleton className="h-6 w-11 rounded-full" />
          </span>
        ) : undefined
      }
    />
  );
}

const BRAVE_HELP = "Brave les bloque : ouvrez brave://settings/privacy, activez les services Google pour les notifications push, puis redémarrez Brave.";
const DETAIL: Record<PushState, string> = {
  on: "Même quand l’application est fermée",
  off: "Même quand l’application est fermée",
  "service-off": "Refusées par ce navigateur. Essayez avec Chrome, Edge, Firefox ou Safari.",
  "install-first": "Installez d’abord l’application (iOS 16.4 ou plus récent).",
  unsupported: "Ce navigateur ne les permet pas. Elles restent sous la cloche.",
  "not-configured": "Pas encore configurées sur ce serveur. Elles restent sous la cloche.",
  blocked: "Bloquées : autorisez-les dans les réglages du navigateur.",
};
