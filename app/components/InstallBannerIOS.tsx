"use client";

import { useEffect, useState } from "react";
import { Smartphone } from "lucide-react";
import { useInstallState } from "@/components/app/install";
import { InstallHint } from "@/components/app/InstallHint";
import { dismissedRecently, InstallCard, rememberDismissal } from "@/components/app/InstallCard";

const KEY = "hotel-ios-pwa-dismissed";

export default function InstallBannerIOS({ appName }: { appName: string }) {
  const state = useInstallState();
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    if (state !== "ios" || dismissedRecently(KEY)) return;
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
      <InstallHint />
    </InstallCard>
  );
}
