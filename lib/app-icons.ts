import { hotelInitial, type HotelIdentity } from "./hotel";

/**
 * The installed app's icons and iOS launch screens, all drawn from the hotel's logo
 * (Paramètres › Hôtel) by app/brand/[file]/route.ts: one source for the sidebar, the
 * browser tab and the home screen. Plain module: the route, the layout and the manifest.
 */

/** Rounded, transparent outside: browser tabs, bookmarks, desktops. */
export const ICON_SIZES = [16, 32, 48, 72, 96, 128, 144, 152, 192, 384, 512] as const;
/** Square, logo inside the 80% safe zone: Android cuts its own shape. */
export const MASKABLE_SIZES = [192, 512] as const;
/** iOS home screen: square and opaque, iOS rounds it itself. */
export const APPLE_ICON_SIZE = 180;
/** iOS launch screens and the device each one is for. */
export const SPLASH_SCREENS = [
  { width: 640, height: 1136, media: "(device-width: 320px) and (device-height: 568px)" },
  { width: 750, height: 1334, media: "(device-width: 375px) and (device-height: 667px)" },
  { width: 1125, height: 2436, media: "(device-width: 375px) and (device-height: 812px)" },
  { width: 1170, height: 2532, media: "(device-width: 390px) and (device-height: 844px)" },
  { width: 1179, height: 2556, media: "(device-width: 393px) and (device-height: 852px)" },
  { width: 1290, height: 2796, media: "(device-width: 430px) and (device-height: 932px)" },
] as const;

export type AppImage =
  | { kind: "icon" | "maskable" | "apple"; size: number }
  | { kind: "splash"; width: number; height: number };

/** File name ⇄ image: icon-192.png, maskable-512.png, apple-touch-icon.png, splash-750x1334.png. */
export function appImageFile(image: AppImage): string {
  if (image.kind === "apple") return "apple-touch-icon.png";
  if (image.kind === "splash") return `splash-${image.width}x${image.height}.png`;
  return `${image.kind}-${image.size}.png`;
}

export function parseAppImageFile(file: string): AppImage | null {
  if (file === "apple-touch-icon.png") return { kind: "apple", size: APPLE_ICON_SIZE };
  const icon = /^(icon|maskable)-(\d+)\.png$/.exec(file);
  if (icon) {
    const kind = icon[1] as "icon" | "maskable";
    const size = Number(icon[2]);
    const sizes: readonly number[] = kind === "icon" ? ICON_SIZES : MASKABLE_SIZES;
    return sizes.includes(size) ? { kind, size } : null;
  }
  const splash = /^splash-(\d+)x(\d+)\.png$/.exec(file);
  if (splash) {
    const [width, height] = [Number(splash[1]), Number(splash[2])];
    return SPLASH_SCREENS.some((s) => s.width === width && s.height === height) ? { kind: "splash", width, height } : null;
  }
  return null;
}

/** A short, stable fingerprint of a text (FNV-1a, 32 bits, hex). */
function fingerprint(text: string): string {
  let hash = 0x811c9dc5;
  for (const char of text) hash = Math.imul(hash ^ char.codePointAt(0)!, 0x01000193);
  return (hash >>> 0).toString(16).padStart(8, "0");
}

/**
 * Changes with every new logo (its file name is new each time) or, without one, with the initial.
 * Launch screens also write the hotel's name, so theirs changes with the name too.
 */
export function appImageVersion(hotel: Pick<HotelIdentity, "name" | "logo_path">, image?: AppImage): string {
  const logo = hotel.logo_path ? hotel.logo_path.slice(hotel.logo_path.lastIndexOf("/") + 1).replace(/\.\w+$/, "") : `initial-${encodeURIComponent(hotelInitial(hotel.name))}`;
  return image?.kind === "splash" ? `${logo}-${fingerprint(hotel.name)}` : logo;
}

/** The image's address; the version makes caches drop the old image as soon as what it shows changes. */
export const appImageUrl = (hotel: Pick<HotelIdentity, "name" | "logo_path">, image: AppImage) =>
  `/brand/${appImageFile(image)}?v=${appImageVersion(hotel, image)}`;
