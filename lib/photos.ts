export const PHOTOS_BUCKET = "request-photos";
export const PHOTOS_PER_REQUEST = 6;
export const PHOTO_MAX_BYTES = 10 * 1024 * 1024;

export const PHOTO_TYPES = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" } as const;
export type PhotoType = keyof typeof PHOTO_TYPES;

export const PHOTO_KINDS = { problem: "Problème", proof: "Preuve" } as const;
export type PhotoKind = keyof typeof PHOTO_KINDS;
export const isPhotoKind = (kind: unknown): kind is PhotoKind => typeof kind === "string" && Object.hasOwn(PHOTO_KINDS, kind);

export const photoKindFor = (status: string): PhotoKind => (status === "OPEN" ? "problem" : "proof");
export const photoKindsFor = (status: string): PhotoKind[] => (status === "OPEN" ? ["problem"] : ["problem", "proof"]);

export interface RequestPhoto {
  id: number;
  kind: PhotoKind;
  created_at: string;
  removable: boolean;
  by: string | null;
}

export type PhotoMark = Pick<RequestPhoto, "id" | "created_at">;
export type RequestPhotoMark = PhotoMark & Pick<RequestPhoto, "kind">;

export const requestPhotoUrl = (id: number) => `/request-photos/${id}`;

export const inOrder = <T extends PhotoMark>(photos: readonly T[]): T[] => [...photos].sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.id - b.id);

export function photoProblem(type: string, bytes: number): string | null {
  if (!(type in PHOTO_TYPES)) return "Seules les photos (JPEG, PNG, WebP) sont acceptées.";
  if (!(bytes > 0) || bytes > PHOTO_MAX_BYTES) return "Photo trop lourde : 10 Mo au plus.";
  return null;
}

export const photoPathPattern = (folder: string) => new RegExp(`^${folder}/[0-9a-f-]{36}\\.(jpg|png|webp)$`);
