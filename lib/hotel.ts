import { APP_NAME } from "./brand";

export interface HotelIdentity {
  id: number;
  name: string;
  description: string;
  city: string;
  country: string;
  logo_path: string | null;
}

export interface Hotel extends HotelIdentity {
  room_sides_by_parity: boolean;
}

export const HOTEL_IDENTITY_COLUMNS = "id, name, description, city, country, logo_path";
export const HOTEL_COLUMNS = `${HOTEL_IDENTITY_COLUMNS}, room_sides_by_parity`;

export const NO_HOTEL: Hotel = { id: 0, name: APP_NAME, description: "", city: "", country: "", logo_path: null, room_sides_by_parity: false };

export const HOTEL_BUCKET = "hotel-public";
export const LOGO_TYPES = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" } as const;
export type LogoType = keyof typeof LOGO_TYPES;
export const LOGO_MAX_BYTES = 1024 * 1024;

export const HOTEL_NAME_MIN = 2;
export const HOTEL_NAME_MAX = 120;
export const HOTEL_DESCRIPTION_MAX = 500;
export const HOTEL_PLACE_MAX = 80;

export function hotelLogoUrl(hotel: Pick<HotelIdentity, "logo_path">): string | null {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  return hotel.logo_path && base ? `${base}/storage/v1/object/public/${HOTEL_BUCKET}/${hotel.logo_path}` : null;
}

const withoutPrefix = (name: string) => name.replace(/^(h[oô]tel|the)\s+/i, "").trim();

export const hotelInitial = (name: string) => withoutPrefix(name).charAt(0).toUpperCase() || "H";

export const hotelShortName = (name: string) => withoutPrefix(name) || name.trim();

export const hotelPlace = (hotel: Pick<HotelIdentity, "city" | "country">) => [hotel.city.trim(), hotel.country.trim()].filter(Boolean).join(", ");

export function logoProblem(type: string, bytes: number): string | null {
  if (!(type in LOGO_TYPES)) return "Logo : une image PNG, JPEG ou WebP.";
  if (bytes <= 0 || bytes > LOGO_MAX_BYTES) return "Logo : 1 Mo au plus.";
  return null;
}

export const logoPathPattern = (hotelId: number) => new RegExp(`^${hotelId}/logo-[a-z0-9]+\\.(png|jpg|webp)$`);

export interface HotelIdentityInput {
  name: string;
  description: string;
  city: string;
  country: string;
}

export function checkHotelIdentity(input: HotelIdentityInput): { identity: HotelIdentityInput } | { problem: string } {
  const tidy = (s: string) => s.replace(/\s+/g, " ").trim();
  const identity = { name: tidy(input.name), description: input.description.trim(), city: tidy(input.city), country: tidy(input.country) };
  if (identity.name.length < HOTEL_NAME_MIN || identity.name.length > HOTEL_NAME_MAX) return { problem: `Nom : de ${HOTEL_NAME_MIN} à ${HOTEL_NAME_MAX} caractères.` };
  if (identity.description.length > HOTEL_DESCRIPTION_MAX) return { problem: `Description : ${HOTEL_DESCRIPTION_MAX} caractères au plus.` };
  if (identity.city.length > HOTEL_PLACE_MAX) return { problem: `Ville : ${HOTEL_PLACE_MAX} caractères au plus.` };
  if (identity.country.length < 2 || identity.country.length > HOTEL_PLACE_MAX) return { problem: `Pays : de 2 à ${HOTEL_PLACE_MAX} caractères.` };
  return { identity };
}
