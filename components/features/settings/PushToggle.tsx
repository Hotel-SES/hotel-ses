"use client";

import { useEffect, useState } from "react";
import { BellOff, BellRing } from "lucide-react";
import { Button } from "@/components/ui/button";
import { useFlash } from "@/components/app/notice";
import { PushServiceOff, disablePush, enablePush, isBrave, pushState, type PushState } from "@/components/app/push";

type State = "checking" | PushState;

/**
 * Alerts on this device (web push), on or off by hand; PushAuto asks on the first tap
 * in the app. On an iPhone they exist only for the app on the Home Screen (iOS 16.4+).
 */
export function PushToggle() {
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

  if (state === "checking") return <span className="text-sm text-fg-muted">Vérification…</span>;
  if (state === "on")
    return (
      <Button variant="outline" size="touch" onClick={disable} isLoading={busy} loadingText="Désactivation" leftIcon={<BellOff className="size-4" aria-hidden />}>
        Désactiver sur cet appareil
      </Button>
    );
  if (state === "off" || state === "service-off")
    return (
      <div className="flex flex-col items-start gap-2 sm:items-end">
        {state === "service-off" && (
          <p className="max-w-sm text-sm text-fg-secondary" role="status">
            {isBrave()
              ? "Brave bloque les alertes par défaut : ouvrez brave://settings/privacy, activez les services Google pour les notifications push, redémarrez Brave, puis réessayez."
              : "Le service d’alertes de ce navigateur a refusé l’inscription. Essayez avec Chrome, Edge, Firefox ou Safari."}
          </p>
        )}
        <Button variant="primary" size="touch" onClick={enable} isLoading={busy} loadingText="Activation" leftIcon={<BellRing className="size-4" aria-hidden />}>
          {state === "service-off" ? "Réessayer" : "Activer sur cet appareil"}
        </Button>
      </div>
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
