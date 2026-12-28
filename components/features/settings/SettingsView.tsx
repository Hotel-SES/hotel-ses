"use client";

import type { ReactNode } from "react";
import { ArrowLeft, ChevronDown, LogOut, Monitor, Moon, Sun } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { OriginDropdown } from "@/components/ui/origin-dropdown";
import { GhostIconButton } from "@/components/app/AppShell";
import { Line, Lines, MenuItem, Section } from "@/components/features/PageParts";
import { PushLine } from "./PushLine";
import { HotelSettings } from "./HotelSettings";
import { InstallLine } from "./InstallLine";
import type { HotelIdentity } from "@/lib/hotel";
import { ROLE_LABEL, type Role } from "@/lib/roles";
import { signOutToLogin } from "@/lib/session";
import { setThemePreference, THEME_OPTIONS, useThemePreference, type ThemePreference } from "@/lib/theme";
import { setTextSize, TEXT_SIZE_OPTIONS, useTextSize, type TextSize } from "@/lib/text-size";
import { APP_COMMIT, APP_VERSION } from "@/lib/version";

const THEME_ICONS: Record<ThemePreference, ReactNode> = {
  system: <Monitor className="size-4" aria-hidden />,
  light: <Sun className="size-4" aria-hidden />,
  dark: <Moon className="size-4" aria-hidden />,
};

/** Settings: this device, the signed-in account, and for the admin the hotel's identity. */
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
  return (
    <div className="min-h-dvh">
      <header className="sticky top-0 z-30 border-b border-border bg-bg/85 pt-[var(--safe-top)] backdrop-blur-md">
        <div className="mx-auto flex h-14 w-full max-w-2xl items-center gap-2 px-2 md:px-4">
          <GhostIconButton label="Retour à l’application" href={home}>
            <ArrowLeft aria-hidden />
          </GhostIconButton>
          <h1 className="text-base font-semibold tracking-tight">Paramètres</h1>
        </div>
      </header>

      <main id="main" className="mx-auto flex w-full max-w-2xl flex-col gap-section px-page pb-[calc(2rem+var(--safe-bottom))] pt-section">
        <Section title="Cet appareil">
          <Lines>
            <Line title="Thème" trailing={<ThemeMenu />} />
            <Line title="Taille du texte" trailing={<TextSizeMenu />} />
            <PushLine />
            <InstallLine />
          </Lines>
        </Section>

        <Section title="Mon compte">
          <Lines>
            <Line lead={<Avatar src={avatar} name={displayName} size="md" />} title={displayName} detail={`${ROLE_LABEL[role]} · ${username}`} />
            <Line title="Mot de passe" href="/account/password" chevron />
            <Line title="Se déconnecter" onClick={() => void signOutToLogin()} trailing={<LogOut className="size-4 text-fg-muted" aria-hidden />} />
          </Lines>
        </Section>

        {hotel && <HotelSettings key={JSON.stringify(hotel)} hotel={hotel} />}

        <p className="text-xs tabular-nums text-fg-muted">
          Version {APP_VERSION}
          {APP_COMMIT && <span className="ml-1.5 font-mono">{APP_COMMIT}</span>}
        </p>
      </main>
    </div>
  );
}

function ThemeMenu() {
  const theme = useThemePreference();
  return (
    <OriginDropdown
      align="end"
      panelLabel="Thème"
      panelClassName="p-1.5"
      trigger={({ open, toggle, panelId }) => (
        <Button variant="ghost" size="touch" onClick={toggle} aria-haspopup="menu" aria-expanded={open} aria-controls={panelId} className="-mr-2 px-2 text-fg-muted" rightIcon={<ChevronDown className="size-4" aria-hidden />}>
          {THEME_OPTIONS.find((o) => o.value === theme)?.label}
        </Button>
      )}
    >
      {({ close }) =>
        THEME_OPTIONS.map((o) => (
          <MenuItem key={o.value} checked={o.value === theme} icon={THEME_ICONS[o.value]} onClick={() => (setThemePreference(o.value), close())}>
            {o.label}
          </MenuItem>
        ))
      }
    </OriginDropdown>
  );
}

function TextSizeMenu() {
  const size = useTextSize();
  return (
    <OriginDropdown
      align="end"
      panelLabel="Taille du texte"
      panelClassName="p-1.5"
      trigger={({ open, toggle, panelId }) => (
        <Button variant="ghost" size="touch" onClick={toggle} aria-haspopup="menu" aria-expanded={open} aria-controls={panelId} className="-mr-2 px-2 text-fg-muted" rightIcon={<ChevronDown className="size-4" aria-hidden />}>
          {TEXT_SIZE_OPTIONS.find((o) => o.value === size)?.label}
        </Button>
      )}
    >
      {({ close }) =>
        TEXT_SIZE_OPTIONS.map((o) => (
          <MenuItem key={o.value} checked={o.value === size} onClick={() => (setTextSize(o.value), close())}>
            {o.label}
          </MenuItem>
        ))
      }
    </OriginDropdown>
  );
}
