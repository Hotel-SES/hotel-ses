import { addPhoto, preparePhoto } from "@/app/photo-actions";
import { PHOTOS_BUCKET, photoProblem, type PhotoKind } from "@/lib/photos";
import { shrinkImage } from "@/lib/image-shrink";
import { createClient } from "@/utils/supabase/client";

const NOT_SENT = "La photo n’a pas pu être envoyée. Vérifiez la connexion.";

export async function sendPhoto(requestId: number, kind: PhotoKind, file: File): Promise<string | null> {
  try {
    const blob = await shrinkImage(file);
    const problem = photoProblem(blob.type, blob.size);
    if (problem) return problem;
    const ticket = await preparePhoto(requestId, { type: blob.type, size: blob.size });
    if (!ticket.success) return ticket.error || "Impossible d’envoyer la photo.";
    const { error } = await createClient().storage.from(PHOTOS_BUCKET).uploadToSignedUrl(ticket.data.path, ticket.data.token, blob, { contentType: blob.type });
    if (error) return NOT_SENT;
    const added = await addPhoto(requestId, { path: ticket.data.path, type: blob.type, size: blob.size, kind });
    return added.success ? null : added.error || "Impossible d’ajouter la photo.";
  } catch {
    return NOT_SENT;
  }
}

export async function sendPhotos(requestId: number, kind: PhotoKind, files: readonly File[]): Promise<string | null> {
  const problems = await Promise.all(files.map((file) => sendPhoto(requestId, kind, file)));
  return problems.find((p) => p !== null) ?? null;
}
