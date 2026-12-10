import type { MetadataRoute } from "next";
import { APP_DESCRIPTION, APP_NAME } from "@/lib/brand";

type Icon = NonNullable<MetadataRoute.Manifest["icons"]>[number];

const icon = (size: number, purpose?: "maskable"): Icon => ({
  src: purpose ? `/icons/icon-maskable-${size}x${size}.png` : `/icons/icon-${size}x${size}.png`,
  sizes: `${size}x${size}`,
  type: "image/png",
  ...(purpose ? { purpose } : {}),
});

/** The installed app (served at /manifest.webmanifest): its name and description come from lib/brand.ts. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: APP_NAME,
    short_name: APP_NAME,
    description: APP_DESCRIPTION,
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
    // the hotel's logo (scripts/generate_pwa_assets.js); maskable ones keep it in the safe zone
    icons: [icon(72), icon(96), icon(128), icon(144), icon(152), icon(192), icon(192, "maskable"), icon(384), icon(512), icon(512, "maskable")],
    shortcuts: [
      { name: "Espace Réception", short_name: "Réception", url: "/login", icons: [{ src: "/icons/icon-96x96.png", sizes: "96x96" }] },
      { name: "Espace RH", short_name: "RH", url: "/login", icons: [{ src: "/icons/icon-96x96.png", sizes: "96x96" }] },
      { name: "Espace Direction", short_name: "Direction", url: "/login", icons: [{ src: "/icons/icon-96x96.png", sizes: "96x96" }] },
    ],
  };
}
