"use client";

import { useState } from "react";
import { Download, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { installApp, useInstallState } from "@/components/app/install";
import { InstallHint } from "@/components/app/InstallHint";
import { useFlash } from "@/components/app/notice";
import { Panel } from "@/components/features/Panel";
import { SettingRow } from "./SettingRow";

/** Installing the app from Paramètres; nothing when it is installed or the browser cannot. */
export function InstallSettings() {
  const state = useInstallState();
  const flash = useFlash();
  const [busy, setBusy] = useState(false);
  const [hint, setHint] = useState(false);

  if (state === "none") return null;

  const install = async () => {
    if (state !== "prompt") return setHint(true);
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
    <Panel title="Application" icon={<Smartphone />}>
      <SettingRow label="Installer l’application">
        <div className="flex flex-col items-start gap-2">
          <Button variant="primary" size="touch" onClick={install} isLoading={busy} loadingText="Installation" leftIcon={<Download className="size-4" aria-hidden />}>
            Installer
          </Button>
          <div role="status">{hint && (state === "ios" ? <InstallHint /> : state === "menu" && <p className="text-sm text-fg-muted">Depuis le menu du navigateur.</p>)}</div>
        </div>
      </SettingRow>
    </Panel>
  );
}
