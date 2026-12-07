/**
 * Photos of a request (table reclamation_photos, private bucket request-photos).
 * Plain module: the server actions, the browser and the tests.
 */

export const PHOTOS_BUCKET = "request-photos";
export const PHOTOS_PER_REQUEST = 6;
/** What the server accepts; the browser shrinks a photo well under it first. */
export const PHOTO_MAX_BYTES = 10 * 1024 * 1024;
/** Longest side a photo is shrunk to before it is sent: sharp on a screen, light on a phone's data. */
export const PHOTO_MAX_SIDE = 1600;

export const PHOTO_TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;
export type PhotoType = keyof typeof PHOTO_TYPES;

export interface RequestPhoto {
  id: number;
  created_at: string;
  /** Added by the person looking (or they are the admin): they may remove it. */
  removable: boolean;
  /** A viewing link, valid a short time. */
  url: string;
}

/** Why this file may not be sent as a request's photo, or null. */
export function photoProblem(type: string, bytes: number): string | null {
  if (!(type in PHOTO_TYPES)) return "Seules les photos (JPEG, PNG, WebP) sont acceptées.";
  if (!(bytes > 0) || bytes > PHOTO_MAX_BYTES) return "Photo trop lourde : 10 Mo au plus.";
  return null;
}

/** A stored photo's path for its request: `<request>/<uuid>.<ext>` (the database checks the same). */
export const photoPathPattern = (requestId: number) => new RegExp(`^${requestId}/[0-9a-f-]{36}\\.(jpg|png|webp)$`);

/** The size a photo is shrunk to: its longest side at most `max`, the proportions kept. */
export function fitWithin(width: number, height: number, max = PHOTO_MAX_SIDE): { width: number; height: number } {
  const scale = Math.min(1, max / Math.max(width, height));
  return { width: Math.round(width * scale), height: Math.round(height * scale) };
}
