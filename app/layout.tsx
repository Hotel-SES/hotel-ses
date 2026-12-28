import type { Metadata, Viewport } from "next";
import "./globals.css";
import { PwaProvider } from "@/components/app/pwa";
import InstallBannerAndroid from "@/app/components/InstallBannerAndroid";
import InstallBannerIOS from "@/app/components/InstallBannerIOS";
import { ThemeProvider } from "@/app/components/ThemeProvider";
import { THEME_INIT_SCRIPT } from "@/lib/theme-script";
import { Plus_Jakarta_Sans, IBM_Plex_Mono } from "next/font/google";
import { cn } from "@/lib/utils";
import { appDescription } from "@/lib/brand";
import { hotelShortName } from "@/lib/hotel";
import { APPLE_ICON_SIZE, SPLASH_SCREENS, appImageUrl, type AppImage } from "@/lib/app-icons";
import { loadHotelIdentity } from "@/lib/server/hotel";

// Self-hosted by next/font; exposed as CSS variables consumed by the
// Tailwind theme in globals.css (--font-sans / --font-mono).
const jakarta = Plus_Jakarta_Sans({
  subsets: ["latin", "latin-ext"],
  weight: ["400", "500", "600", "700", "800"],
  variable: "--font-jakarta",
  display: "swap",
});
const plexMono = IBM_Plex_Mono({
  subsets: ["latin"],
  weight: ["400", "500", "600"],
  variable: "--font-plex-mono",
  display: "swap",
});

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  // Pinch-zoom stays enabled (WCAG 1.4.4 Resize Text).
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: dark)", color: "#111113" },
    { media: "(prefers-color-scheme: light)", color: "#fafafa" },
  ],
};

export async function generateMetadata(): Promise<Metadata> {
  // icons and launch screens are drawn from the hotel's logo (Paramètres › Hôtel)
  const hotel = await loadHotelIdentity();
  const image = (i: AppImage) => appImageUrl(hotel, i);
  return {
    // each page names itself; the tab reads « Chambres · Hôtel Méditerranée » (the product's name when the hotel can't be read)
    title: { default: hotel.name, template: `%s · ${hotel.name}` },
    description: appDescription(hotel.name),
    applicationName: hotel.name,
    manifest: "/manifest.webmanifest",
    appleWebApp: {
      capable: true,
      statusBarStyle: "black-translucent",
      title: hotelShortName(hotel.name),
      startupImage: SPLASH_SCREENS.map(({ width, height, media }) => ({ url: image({ kind: "splash", width, height }), media })),
    },
    icons: {
      apple: [{ url: image({ kind: "apple", size: APPLE_ICON_SIZE }), sizes: `${APPLE_ICON_SIZE}x${APPLE_ICON_SIZE}` }],
      icon: [16, 32, 48].map((size) => ({ url: image({ kind: "icon", size }), sizes: `${size}x${size}`, type: "image/png" })),
    },
    other: {
      "mobile-web-app-capable": "yes",
      "apple-mobile-web-app-capable": "yes",
      "apple-mobile-web-app-status-bar-style": "black-translucent",
      "msapplication-TileColor": "#111113",
      "msapplication-TileImage": image({ kind: "icon", size: 144 }),
    },
  };
}

export default async function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  const hotel = await loadHotelIdentity();
  return (
    <html
      lang="fr"
      suppressHydrationWarning
      className={cn("font-sans antialiased", jakarta.variable, plexMono.variable)}
    >
      <head>
        <script
          dangerouslySetInnerHTML={{
            __html: THEME_INIT_SCRIPT,
          }}
        />
      </head>
      <body>
        <a href="#main" className="skip-link">
          Aller au contenu principal
        </a>
        <ThemeProvider>
          <PwaProvider>{children}</PwaProvider>
        </ThemeProvider>

        {/* PWA install prompts */}
        <InstallBannerAndroid appName={hotel.name} />
        <InstallBannerIOS appName={hotel.name} />
      </body>
    </html>
  );
}
