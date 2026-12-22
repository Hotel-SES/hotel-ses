"use client";

import { useState } from "react";
import { Download, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { installApp, useInstallState } from "@/components/app/install";
import { InstallSteps } from "@/components/app/InstallSteps";
import { useFlash } from "@/components/app/notice";
import { Panel } from "@/components/features/Panel";
import { SettingRow } from "./SettingRow";

/** Installing the app from Paramètres; nothing when it is installed or the browser cannot. */
export function InstallSettings() {
  const state = useInstallState();
  const flash = useFlash();
  const [busy, setBusy] = useState(false);

  if (state === "none") return null;

  const install = async () => {
    setBusy(true);
    try {
      if (await installApp()) flash("success", "L’application est installée.");
    } catch (err) {
      console.error("Failed to install the app:", err);
      flash("danger", "Impossible d’installer l’application. Essayez depuis le menu du navigateur.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Panel title="Application" description="Pour l’avoir à portée de main sur cet appareil." icon={<Smartphone />}>
      <SettingRow label="Installer l’application" description="Ouvrez-la depuis son icône, en plein écran et plus rapidement.">
        {state === "prompt" && (
          <Button variant="primary" size="touch" onClick={install} isLoading={busy} loadingText="Installation" leftIcon={<Download className="size-4" aria-hidden />}>
            Installer
          </Button>
        )}
        {state === "ios" && <InstallSteps />}
        {state === "menu" && <p className="text-sm text-fg-muted">Ouvrez le menu du navigateur, puis choisissez « Installer l’application ».</p>}
      </SettingRow>
    </Panel>
  );
}
