import { APP_NAME } from "./brand";

/**
 * The hotel's own identity and settings (table hotels): what the admin changes in the
 * app (Paramètres › Hôtel, « Parc des chambres ») instead of the code. One hotel per
 * deployment today. The product's name (lib/brand.ts) is not the hotel's.
 * Plain module: the server, the pages and the tests.
 */

/** What anyone may read, signed in or not: the sign-in page, the privacy and terms pages. */
export interface HotelIdentity {
  id: number;
  name: string;
  description: string;
  city: string;
  country: string;
  /** In the public bucket `HOTEL_BUCKET`; null: no logo (the hotel's initial is shown). */
  logo_path: string | null;
}

export interface Hotel extends HotelIdentity {
  /** The plan splits each corridor into odd and even numbers (« Parc des chambres »). */
  room_sides_by_parity: boolean;
}

/** The columns anyone may read (also the select string; the database grants the same). */
export const HOTEL_IDENTITY_COLUMNS = "id, name, description, city, country, logo_path";
/** The columns the app reads once signed in. */
export const HOTEL_COLUMNS = `${HOTEL_IDENTITY_COLUMNS}, room_sides_by_parity`;

/** What the app shows when the hotel cannot be read: the product, not a wrong hotel. */
export const NO_HOTEL: Hotel = { id: 0, name: APP_NAME, description: "", city: "", country: "", logo_path: null, room_sides_by_parity: false };

/** The logo's public bucket (migration 20261204150000_hotel_identity.sql). */
export const HOTEL_BUCKET = "hotel-public";
/** The logo files the bucket takes, and their extension in the file name. */
export const LOGO_TYPES = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" } as const;
export type LogoType = keyof typeof LOGO_TYPES;
export const LOGO_MAX_BYTES = 1024 * 1024;

export const HOTEL_NAME_MIN = 2;
export const HOTEL_NAME_MAX = 120;
export const HOTEL_DESCRIPTION_MAX = 500;
export const HOTEL_PLACE_MAX = 80;

/** The logo's address, or null without one. The file name changes with each new logo, so caches never show an old one. */
export function hotelLogoUrl(hotel: Pick<HotelIdentity, "logo_path">): string | null {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return hotel.logo_path && base ? `${base}/storage/v1/object/public/${HOTEL_BUCKET}/${hotel.logo_path}` : null;
}

/** The name without its « Hôtel » prefix: « Hôtel Méditerranée » → « Méditerranée ». */
const withoutPrefix = (name: string) => name.replace(/^(h[oô]tel|the)\s+/i, "").trim();

/** The letter shown in place of a missing logo: « Hôtel Méditerranée » → « M ». */
export const hotelInitial = (name: string) => withoutPrefix(name).charAt(0).toUpperCase() || "H";

/** Under the home-screen icon, where about 12 characters fit: « Méditerranée ». */
export const hotelShortName = (name: string) => withoutPrefix(name) || name.trim();

/** « Hammamet, Tunisie », or what of it is known. */
export const hotelPlace = (hotel: Pick<HotelIdentity, "city" | "country">) => [hotel.city.trim(), hotel.country.trim()].filter(Boolean).join(", ");

/** Why a logo file is refused, or null. */
export function logoProblem(type: string, bytes: number): string | null {
  if (!(type in LOGO_TYPES)) return "Logo : une image PNG, JPEG ou WebP.";
  if (bytes <= 0 || bytes > LOGO_MAX_BYTES) return "Logo : 1 Mo au plus.";
  return null;
}

/** A logo's place in the bucket: the hotel's folder, a new random name each time. */
export const logoPathPattern = (hotelId: number) => new RegExp(`^${hotelId}/logo-[a-z0-9]+\\.(png|jpg|webp)$`);

export interface HotelIdentityInput {
  name: string;
  description: string;
  city: string;
  country: string;
}

/** The identity as it will be saved (spaces tidied), or why it is refused. */
export function checkHotelIdentity(input: HotelIdentityInput): { identity: HotelIdentityInput } | { problem: string } {
  const tidy = (s: string) => s.replace(/\s+/g, " ").trim();
  const identity = { name: tidy(input.name), description: input.description.trim(), city: tidy(input.city), country: tidy(input.country) };
  if (identity.name.length < HOTEL_NAME_MIN || identity.name.length > HOTEL_NAME_MAX) return { problem: `Nom : de ${HOTEL_NAME_MIN} à ${HOTEL_NAME_MAX} caractères.` };
  if (identity.description.length > HOTEL_DESCRIPTION_MAX) return { problem: `Description : ${HOTEL_DESCRIPTION_MAX} caractères au plus.` };
  if (identity.city.length > HOTEL_PLACE_MAX) return { problem: `Ville : ${HOTEL_PLACE_MAX} caractères au plus.` };
  if (identity.country.length < 2 || identity.country.length > HOTEL_PLACE_MAX) return { problem: `Pays : de 2 à ${HOTEL_PLACE_MAX} caractères.` };
  return { identity };
}
