export const PHOTOS_BUCKET = "request-photos";
export const PHOTOS_PER_REQUEST = 6;
export const PHOTO_MAX_BYTES = 10 * 1024 * 1024;

export const PHOTO_TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;
export type PhotoType = keyof typeof PHOTO_TYPES;

export interface RequestPhoto {
  id: number;
  created_at: string;
  removable: boolean;
  url: string;
}

export function photoProblem(type: string, bytes: number): string | null {
  if (!(type in PHOTO_TYPES)) return "Seules les photos (JPEG, PNG, WebP) sont acceptées.";
  if (!(bytes > 0) || bytes > PHOTO_MAX_BYTES) return "Photo trop lourde : 10 Mo au plus.";
  return null;
}

export const photoPathPattern = (requestId: number) => new RegExp(`^${requestId}/[0-9a-f-]{36}\\.(jpg|png|webp)$`);
