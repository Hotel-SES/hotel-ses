import { addServicePhoto, prepareServicePhoto } from "@/app/guest-service-actions";
import { prepareLostPhoto, setLostPhoto } from "@/app/lost-item-actions";
import { addPhoto, preparePhoto } from "@/app/photo-actions";
import { PHOTOS_BUCKET, photoProblem, type PhotoKind } from "@/lib/photos";
import { shrinkImage } from "@/lib/image-shrink";
import { createClient } from "@/utils/supabase/client";

const NOT_SENT = "La photo n’a pas pu être envoyée. Vérifiez la connexion.";

type Ticket = { success: true; data: { path: string; token: string } } | { success: false; error: string };
type Added = { success: boolean; error?: string };
type Sent = { path: string; type: string; size: number };

async function upload(file: File, prepare: (file: { type: string; size: number }) => Promise<Ticket>, add: (photo: Sent) => Promise<Added>): Promise<string | null> {
  try {
    const blob = await shrinkImage(file);
    const problem = photoProblem(blob.type, blob.size);
    if (problem) return problem;
    const ticket = await prepare({ type: blob.type, size: blob.size });
    if (!ticket.success) return ticket.error || "Impossible d’envoyer la photo.";
    const { error } = await createClient().storage.from(PHOTOS_BUCKET).uploadToSignedUrl(ticket.data.path, ticket.data.token, blob, { contentType: blob.type });
    if (error) return NOT_SENT;
    const added = await add({ path: ticket.data.path, type: blob.type, size: blob.size });
    return added.success ? null : added.error || "Impossible d’ajouter la photo.";
  } catch {
    return NOT_SENT;
  }
}

export const sendPhoto = (requestId: number, kind: PhotoKind, file: File) =>
  upload(
    file,
    (f) => preparePhoto(requestId, f),
    (photo) => addPhoto(requestId, { ...photo, kind })
  );

export const sendServicePhoto = (serviceId: number, file: File) =>
  upload(
    file,
    (f) => prepareServicePhoto(serviceId, f),
    (photo) => addServicePhoto(serviceId, photo)
  );

export const sendLostPhoto = (itemId: number, file: File) =>
  upload(
    file,
    (f) => prepareLostPhoto(itemId, f),
    (photo) => setLostPhoto(itemId, photo)
  );

export async function sendPhotos(requestId: number, kind: PhotoKind, files: readonly File[]): Promise<string | null> {
  const problems = await Promise.all(files.map((file) => sendPhoto(requestId, kind, file)));
  return problems.find((p) => p !== null) ?? null;
}
