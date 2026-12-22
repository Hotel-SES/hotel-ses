"use client";

import { useState } from "react";
import { Download, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { installApp, useInstallState } from "@/components/app/install";
import { dismissedRecently, InstallCard, rememberDismissal } from "@/components/app/InstallCard";

const KEY = "hotel-pwa-dismissed";

/** `appName`: the hotel's, as the installed app is named. */
export default function InstallBannerAndroid({ appName }: { appName: string }) {
  const state = useInstallState();
  const [closed, setClosed] = useState(false);

  if (state !== "prompt" || closed || dismissedRecently(KEY)) return null;

  const dismiss = () => {
    rememberDismissal(KEY);
    setClosed(true);
  };
  const install = async () => {
    try {
      if (!(await installApp())) dismiss();
    } catch (err) {
      console.error("Failed to install the app:", err);
      dismiss();
    }
  };

  return (
    <InstallCard
      title={`Installer ${appName}`}
      icon={<Smartphone />}
      onDismiss={dismiss}
      actions={
        <>
          <Button variant="ghost" size="sm" onClick={dismiss}>
            Plus tard
          </Button>
          <Button variant="primary" size="sm" onClick={install} leftIcon={<Download className="size-3.5" aria-hidden />}>
            Installer
          </Button>
        </>
      }
    >
      Ouvrez-la depuis votre écran d’accueil, en plein écran et plus rapidement. Aussi dans Paramètres.
    </InstallCard>
  );
}
