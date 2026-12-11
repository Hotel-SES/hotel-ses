"use client";

import { useEffect, useState } from "react";
import { Share, SquarePlus, Smartphone } from "lucide-react";
import { dismissedRecently, InstallCard, isStandaloneApp, rememberDismissal } from "@/components/app/InstallCard";

const KEY = "hotel-ios-pwa-dismissed";

/** `appName`: the hotel's, as the installed app is named. */
export default function InstallBannerIOS({ appName }: { appName: string }) {
  const [visible, setVisible] = useState(false);

  useEffect(() => {
    const ua = window.navigator.userAgent.toLowerCase();
    const isIOS = /iphone|ipad|ipod/.test(ua);
    if (!isIOS || isStandaloneApp() || dismissedRecently(KEY)) return;
    // Wait a moment so it doesn't flash on page load.
    const timer = window.setTimeout(() => setVisible(true), 2000);
    return () => window.clearTimeout(timer);
  }, []);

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
      <ol className="mt-1 flex flex-col gap-1.5">
        <li className="flex items-center gap-2">
          <Share className="size-4 shrink-0 text-fg" aria-hidden /> Touchez Partager dans Safari
        </li>
        <li className="flex items-center gap-2">
          <SquarePlus className="size-4 shrink-0 text-fg" aria-hidden /> Choisissez « Sur l’écran d’accueil »
        </li>
      </ol>
    </InstallCard>
  );
}
