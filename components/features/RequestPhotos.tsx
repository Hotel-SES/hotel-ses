"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Camera, ImagePlus, Loader2, X } from "lucide-react";
import { addPhoto, preparePhoto, removePhoto, requestPhotos } from "@/app/photo-actions";
import { useFlash } from "@/components/app/notice";
import { PHOTOS_BUCKET, PHOTOS_PER_REQUEST, fitWithin, photoProblem, type RequestPhoto } from "@/lib/photos";
import { cn } from "@/lib/utils";
import { createClient } from "@/utils/supabase/client";

/** A photo on its way: shown at once from the device, while it is shrunk and sent. */
type Sending = { key: string; preview: string };

/**
 * Shrinks a photo before it is sent (longest side 1600 px, JPEG): a phone's 4 MB
 * picture becomes about 300 KB, which the hotel's Wi-Fi and the staff's data plans
 * both welcome. The browser applies the camera's orientation; a transparent PNG
 * gets a white background.
 */
async function shrink(file: File): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const { width, height } = fitWithin(bitmap.width, bitmap.height);
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("No canvas");
  context.fillStyle = "#fff";
  context.fillRect(0, 0, width, height);
  context.drawImage(bitmap, 0, 0, width, height);
  bitmap.close();
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error("No JPEG"))), "image/jpeg", 0.82));
}

/**
 * The photos of a request: what the problem looks like. Anyone who sees the request
 * adds some (the camera on a phone, a file or a drop on a computer); each person
 * removes their own. A tap opens the photo full size.
 */
export function RequestPhotos({ requestId, className }: { requestId: number; className?: string }) {
  const flash = useFlash();
  const reduce = useReducedMotion();
  const id = useId();
  const input = useRef<HTMLInputElement>(null);
  const [photos, setPhotos] = useState<RequestPhoto[] | null>(null);
  const [sending, setSending] = useState<Sending[]>([]);
  const [dragging, setDragging] = useState(false);

  const load = useCallback(async () => {
    const res = await requestPhotos(requestId);
    if (res.success) setPhotos(res.data.photos);
    else setPhotos([]);
  }, [requestId]);

  useEffect(() => {
    void load();
  }, [load]);

  const room = PHOTOS_PER_REQUEST - (photos?.length ?? 0) - sending.length;

  const send = async (files: File[]) => {
    const chosen = files.filter((f) => f.type.startsWith("image/")).slice(0, Math.max(0, room));
    if (files.length > chosen.length) flash("danger", room <= 0 ? `${PHOTOS_PER_REQUEST} photos au plus par demande.` : "Seules les photos sont acceptées, six au plus.");
    await Promise.all(
      chosen.map(async (file) => {
        const item = { key: `${file.name}-${file.size}-${Math.random()}`, preview: URL.createObjectURL(file) };
        setSending((prev) => [...prev, item]);
        try {
          let blob: Blob;
          try {
            blob = await shrink(file);
          } catch {
            // a format this browser cannot draw (HEIC on a computer): send it as it is if the server takes it
            blob = file;
          }
          const problem = photoProblem(blob.type, blob.size);
          if (problem) return flash("danger", problem);
          const ticket = await preparePhoto(requestId, { type: blob.type, size: blob.size });
          if (!ticket.success) return flash("danger", ticket.error || "Impossible d’envoyer la photo.");
          const { error } = await createClient().storage.from(PHOTOS_BUCKET).uploadToSignedUrl(ticket.data.path, ticket.data.token, blob, { contentType: blob.type });
          if (error) return flash("danger", "La photo n’a pas pu être envoyée. Vérifiez la connexion.");
          const added = await addPhoto(requestId, { path: ticket.data.path, type: blob.type, size: blob.size });
          if (!added.success) return flash("danger", added.error || "Impossible d’ajouter la photo.");
        } finally {
          URL.revokeObjectURL(item.preview);
          setSending((prev) => prev.filter((s) => s.key !== item.key));
        }
      })
    );
    await load();
  };

  const remove = async (photo: RequestPhoto) => {
    setPhotos((prev) => prev?.filter((p) => p.id !== photo.id) ?? null);
    const res = await removePhoto(photo.id);
    if (!res.success) {
      flash("danger", res.error || "Impossible de retirer la photo.");
      await load();
    }
  };

  const tile = "relative aspect-square overflow-hidden rounded-lg border border-border bg-surface-hover";
  const appear = { initial: { opacity: 0, scale: reduce ? 1 : 0.9 }, animate: { opacity: 1, scale: 1 }, exit: { opacity: 0, scale: reduce ? 1 : 0.9 } };

  return (
    <section
      aria-labelledby={`${id}-title`}
      className={cn("flex flex-col gap-2 rounded-xl transition-colors", dragging && "bg-brand-subtle outline-2 outline-dashed outline-brand", className)}
      onDragOver={(e) => {
        if (room <= 0 || !e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void send([...e.dataTransfer.files]);
      }}
    >
      <div className="flex items-center justify-between gap-2">
        <h3 id={`${id}-title`} className="text-sm font-medium text-fg">
          Photos{photos?.length ? ` · ${photos.length}` : ""}
        </h3>
        {room > 0 && (
          <button
            type="button"
            onClick={() => input.current?.click()}
            className="focus-ring inline-flex h-9 items-center gap-1.5 rounded-lg px-2.5 text-sm font-medium text-fg-secondary hover:bg-surface-hover hover:text-fg"
          >
            <Camera className="size-4 md:hidden" aria-hidden />
            <ImagePlus className="hidden size-4 md:block" aria-hidden />
            Ajouter une photo
          </button>
        )}
        <input
          ref={input}
          type="file"
          accept="image/*"
          multiple
          hidden
          onChange={(e) => {
            void send([...(e.target.files ?? [])]);
            e.target.value = "";
          }}
        />
      </div>

      {photos === null ? (
        <p className="flex items-center gap-2 text-sm text-fg-muted">
          <Loader2 className="size-4 animate-spin" aria-hidden /> Chargement des photos…
        </p>
      ) : photos.length || sending.length ? (
        <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4">
          <AnimatePresence initial={false}>
            {photos.map((photo, i) => (
              <motion.li key={photo.id} layout={!reduce} {...appear} className={tile}>
                <a href={photo.url} target="_blank" rel="noopener noreferrer" className="focus-ring block size-full" aria-label={`Ouvrir la photo ${i + 1} en grand`}>
                  <img src={photo.url} alt="" loading="lazy" className="size-full object-cover" />
                </a>
                {photo.removable && (
                  <button
                    type="button"
                    onClick={() => void remove(photo)}
                    aria-label={`Retirer la photo ${i + 1}`}
                    className="focus-ring absolute right-1 top-1 grid size-7 place-items-center rounded-full bg-black/60 text-white hover:bg-black/80"
                  >
                    <X className="size-4" aria-hidden />
                  </button>
                )}
              </motion.li>
            ))}
            {sending.map((s) => (
              <motion.li key={s.key} layout={!reduce} {...appear} className={tile} aria-label="Photo en cours d’envoi">
                <img src={s.preview} alt="" className="size-full object-cover opacity-50" />
                <span className="absolute inset-0 grid place-items-center">
                  <Loader2 className="size-6 animate-spin text-fg" aria-hidden />
                </span>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      ) : (
        <p className="text-sm text-fg-muted">Aucune photo. Ajoutez-en une pour montrer le problème<span className="hidden md:inline">, ou glissez-la ici</span>.</p>
      )}
      <p className="sr-only" aria-live="polite">
        {sending.length ? `Envoi de ${sending.length} photo${sending.length > 1 ? "s" : ""}…` : ""}
      </p>
    </section>
  );
}

/** « Photos » folded under a request in a list: the photos load only once it is opened. */
export function RequestPhotosDisclosure({ requestId }: { requestId: number }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="group mt-2" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="focus-ring inline-flex h-9 cursor-pointer list-none items-center gap-1.5 rounded-lg px-1 text-sm font-medium text-fg-secondary hover:text-fg [&::-webkit-details-marker]:hidden">
        <Camera className="size-4" aria-hidden />
        Photos
      </summary>
      {open && <RequestPhotos requestId={requestId} className="mt-1" />}
    </details>
  );
}
