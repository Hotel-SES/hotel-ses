import type { MetadataRoute } from "next";
import { appDescription } from "@/lib/brand";
import { hotelShortName } from "@/lib/hotel";
import { ICON_SIZES, MASKABLE_SIZES, appImageUrl } from "@/lib/app-icons";
import { loadHotelIdentity } from "@/lib/server/hotel";

/** The installed app (served at /manifest.webmanifest): the hotel's name and logo, as in the menu. */
export const dynamic = "force-dynamic";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const hotel = await loadHotelIdentity();
  const shortcutIcon = [{ src: appImageUrl(hotel, { kind: "icon", size: 96 }), sizes: "96x96" }];
  return {
    name: hotel.name,
    short_name: hotelShortName(hotel.name),
    description: appDescription(hotel.name),
    start_url: "/login",
    scope: "/",
    display: "standalone",
    display_override: ["window-controls-overlay", "standalone", "minimal-ui"],
    orientation: "portrait-primary",
    background_color: "#111113",
    theme_color: "#111113",
    lang: "fr",
    dir: "ltr",
    categories: ["business", "productivity"],
    icons: [
      ...ICON_SIZES.filter((size) => size >= 72).map((size) => ({ src: appImageUrl(hotel, { kind: "icon", size }), sizes: `${size}x${size}`, type: "image/png" })),
      ...MASKABLE_SIZES.map((size) => ({ src: appImageUrl(hotel, { kind: "maskable", size }), sizes: `${size}x${size}`, type: "image/png", purpose: "maskable" as const })),
    ],
    shortcuts: [
      { name: "Espace Réception", short_name: "Réception", url: "/login", icons: shortcutIcon },
      { name: "Espace RH", short_name: "RH", url: "/login", icons: shortcutIcon },
      { name: "Espace Direction", short_name: "Direction", url: "/login", icons: shortcutIcon },
    ],
  };
}
