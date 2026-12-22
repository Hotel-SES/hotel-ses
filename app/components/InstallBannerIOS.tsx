"use client";

import { useEffect, useState } from "react";
import { Smartphone } from "lucide-react";
import { useInstallState } from "@/components/app/install";
import { InstallSteps } from "@/components/app/InstallSteps";
import { dismissedRecently, InstallCard, rememberDismissal } from "@/components/app/InstallCard";

const KEY = "hotel-ios-pwa-dismissed";

/** `appName`: the hotel's, as the installed app is named. */
export default function InstallBannerIOS({ appName }: { appName: string }) {
  const state = useInstallState();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (state !== "ios" || dismissedRecently(KEY)) return;
    // Wait a moment so it doesn't flash on page load.
    const timer = window.setTimeout(() => setVisible(true), 2000);
    return () => window.clearTimeout(timer);
  }, [state]);

  if (!visible) return null;

  return (
    <InstallCard
      title={`Ajouter ${appName} à l’écran d’accueil`}
      icon={<Smartphone />}
      onDismiss={() => {
        rememberDismissal(KEY);
        setVisible(false);
      }}
    >
      <InstallSteps />
      <p className="mt-2">Ces étapes restent dans Paramètres.</p>
    </InstallCard>
  );
}
