"use client";

import type { ReactNode } from "react";
import { ArrowLeft, AtSign, BellRing, Info, KeyRound, LogOut, Monitor, Moon, Palette, Sun, UserRound } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { ButtonLink } from "@/components/ui/button-link";
import { GhostIconButton } from "@/components/app/AppShell";
import { Panel } from "@/components/features/Panel";
import { Segmented } from "@/components/features/Forms";
import { PushToggle } from "./PushToggle";
import { HotelSettings } from "./HotelSettings";
import type { HotelIdentity } from "@/lib/hotel";
import { ROLE_LABEL, type Role } from "@/lib/roles";
import { signOutToLogin } from "@/lib/session";
import { setThemePreference, THEME_OPTIONS, useThemePreference, type ThemePreference } from "@/lib/theme";
import { setTextSize, TEXT_SIZE_OPTIONS, useTextSize, type TextSize } from "@/lib/text-size";
import { APP_COMMIT, APP_VERSION } from "@/lib/version";

const THEME_ICONS: Record<ThemePreference, ReactNode> = {
  system: <Monitor aria-hidden />,
  light: <Sun aria-hidden />,
  dark: <Moon aria-hidden />,
};
const THEME_CHOICES = THEME_OPTIONS.map((o) => ({ ...o, icon: THEME_ICONS[o.value] }));

/**
 * Settings page: per-device preferences, the signed-in account, and for the admin the
 * hotel's identity.
 * Sections are Panels of SettingRows, so new settings slot in without new layout.
 */
export function SettingsView({
  role,
  home,
  username,
  displayName,
  avatar,
  hotel,
}: {
  role: Role;
  /** Where « Retour à l’application » goes: the account's home page (lib/routes.ts homeFor). */
  home: string;
  username: string;
  displayName: string;
  avatar: string | null;
  /** Given to whoever may change the hotel's identity (hotel.manage). */
  hotel: HotelIdentity | null;
}) {
  const theme = useThemePreference();
  const textSize = useTextSize();

  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-border bg-bg/85 pt-[var(--safe-top)] backdrop-blur-md">
        <div className="mx-auto flex h-14 w-full max-w-3xl items-center gap-2 px-2 md:px-4">
          <GhostIconButton label="Retour à l’application" href={home}>
            <ArrowLeft aria-hidden />
          </GhostIconButton>
          <h1 className="text-base font-semibold tracking-tight">Paramètres</h1>
        </div>
      </header>

      <main id="main" className="mx-auto flex w-full max-w-3xl flex-col gap-section px-page pb-[calc(2rem+var(--safe-bottom))] pt-section">
        <Panel title="Apparence" description="Apparence de Hotel SES sur cet appareil." icon={<Palette />}>
          <div className="flex flex-col divide-y divide-border">
            <SettingRow label="Thème" description="Le mode Système suit le réglage clair ou sombre de votre appareil.">
              <Segmented<ThemePreference> label="Thème" hideLabel value={theme} onChange={setThemePreference} options={THEME_CHOICES} />
            </SettingRow>
            <SettingRow label="Taille du texte" description="Agrandit le texte et les éléments de toutes les pages.">
              <Segmented<TextSize> label="Taille du texte" hideLabel value={textSize} onChange={setTextSize} options={TEXT_SIZE_OPTIONS} />
            </SettingRow>
          </div>
        </Panel>

        <Panel title="Notifications" description="Ce qui vous concerne : une demande qu’on vous confie, un changement de vos horaires, un message." icon={<BellRing />}>
          <SettingRow label="Alertes sur cet appareil" description="Recevez une alerte même quand l’application est fermée. Vos notifications restent de toute façon sous la cloche.">
            <PushToggle />
          </SettingRow>
        </Panel>

        <Panel title="Compte" description="Votre compte personnel." icon={<UserRound />}>
          <div className="flex flex-col divide-y divide-border">
            <SettingRow label="Nom">
              <span className="inline-flex items-center gap-2.5 text-sm text-fg">
                <Avatar src={avatar} name={displayName} size="md" /> {displayName}
              </span>
            </SettingRow>
            <SettingRow label="Identifiant">
              <span className="inline-flex items-center gap-1.5 font-mono text-sm text-fg">
                <AtSign className="size-4 text-fg-muted" aria-hidden /> {username}
              </span>
            </SettingRow>
            <SettingRow label="Accès" description="Les pages et les actions permises. Modifié par le responsable informatique ou l’administrateur.">
              <span className="text-sm text-fg">{ROLE_LABEL[role]}</span>
            </SettingRow>
            <SettingRow label="Mot de passe" description="Changez-le régulièrement, et tout de suite si vous pensez qu’il est connu.">
              <ButtonLink href="/account/password" variant="outline" size="touch" leftIcon={<KeyRound className="size-4" aria-hidden />}>
                Changer le mot de passe
              </ButtonLink>
            </SettingRow>
          </div>
          <div className="mt-4 flex justify-end">
            <Button type="button" variant="secondary" size="touch" onClick={() => void signOutToLogin()} leftIcon={<LogOut className="size-4" aria-hidden />}>
              Se déconnecter
            </Button>
          </div>
        </Panel>

        {hotel && <HotelSettings key={JSON.stringify(hotel)} hotel={hotel} />}

        <Panel title="À propos" description="Utile pour signaler un problème : indiquez cette version." icon={<Info />}>
          <SettingRow label="Version">
            <span className="text-sm tabular-nums text-fg">
              {APP_VERSION}
              {APP_COMMIT && <span className="ml-2 font-mono text-fg-muted">{APP_COMMIT}</span>}
            </span>
          </SettingRow>
        </Panel>
      </main>
    </div>
  );
}

/** One setting: label and help text on the left, its control on the right (stacked on phones). */
function SettingRow({ label, description, children }: { label: string; description?: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-3 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between sm:gap-6">
      <div className="min-w-0 sm:flex-1">
        <p className="text-sm font-medium text-fg">{label}</p>
        {description && <p className="mt-0.5 text-sm text-fg-muted">{description}</p>}
      </div>
      {/* a control, or a sentence explaining why there is none: either way it keeps to its side */}
      <div className="sm:w-72 sm:shrink-0">{children}</div>
    </div>
  );
}
