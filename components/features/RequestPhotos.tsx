"use client";

import { useCallback, useEffect, useId, useRef, useState, type ReactNode } from "react";
import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Camera, ImagePlus, Loader2, StickyNote, X } from "lucide-react";
import { removePhoto, requestPhotos } from "@/app/photo-actions";
import { useFlash } from "@/components/app/notice";
import { SkeletonRegion, times } from "@/components/features/skeletons/shapes";
import { Button } from "@/components/ui/button";
import { Skeleton, SkeletonText } from "@/components/ui/skeleton";
import { inOrder, PHOTO_KINDS, PHOTOS_PER_REQUEST, requestPhotoUrl, type PhotoKind, type PhotoMark, type RequestPhoto, type RequestPhotoMark } from "@/lib/photos";
import { formatDate, formatDateTime, formatTime } from "@/lib/datetime";
import { plural } from "@/lib/format";
import { sendPhoto } from "@/lib/send-photos";
import { cn } from "@/lib/utils";

type Sending = { key: string; preview: string };

const isImage = (file: File) => file.type.startsWith("image/");

function usePhotoChoice(already: number, max = PHOTOS_PER_REQUEST) {
  const flash = useFlash();
  const room = Math.max(0, max - already);
  const choose = (files: File[]) => {
    const chosen = files.filter(isImage).slice(0, room);
    if (files.length > chosen.length) flash("danger", files.every(isImage) ? (max === 1 ? "Une seule photo." : `${max} photos au plus.`) : "Seules les photos sont acceptées.");
    return chosen;
  };
  return { room, choose };
}

function useSendPhotos(requestId: number, kind: PhotoKind, already: number) {
  const flash = useFlash();
  const [sending, setSending] = useState<Sending[]>([]);
  const { room, choose } = usePhotoChoice(already + sending.length);

  const send = async (files: File[]) => {
    const sent = await Promise.all(
      choose(files).map(async (file) => {
        const item = { key: `${file.name}-${file.size}-${Math.random()}`, preview: URL.createObjectURL(file) };
        setSending((prev) => [...prev, item]);
        const problem = await sendPhoto(requestId, kind, file);
        URL.revokeObjectURL(item.preview);
        setSending((prev) => prev.filter((s) => s.key !== item.key));
        if (problem) flash("danger", problem);
        return problem === null;
      })
    );
    return sent.filter(Boolean).length;
  };

  return { sending, room, send };
}

function PhotoInput({ camera, onFiles, children }: { camera?: boolean; onFiles: (files: File[]) => void; children: (open: () => void) => ReactNode }) {
  const input = useRef<HTMLInputElement>(null);
  return (
    <>
      {children(() => input.current?.click())}
      <input
        ref={input}
        type="file"
        accept="image/*"
        {...(camera ? { capture: "environment" as const } : { multiple: true })}
        hidden
        onChange={(e) => {
          onFiles([...(e.target.files ?? [])]);
          e.target.value = "";
        }}
      />
    </>
  );
}

function PhotoButtons({ busy, about, onNote, full, onFiles }: { busy?: boolean; about?: string; onNote?: () => void; full?: boolean; onFiles: (files: File[]) => void }) {
  const named = (text: string) => (about ? `${text}, ${about}` : text);
  return (
    <div className="flex gap-2">
      {!full && (
        <PhotoInput camera onFiles={onFiles}>
          {(open) => (
            <Button variant="outline" size="touch" className="min-w-0 flex-1 px-2 pointer-fine:hidden" disabled={busy} onClick={open} aria-label={named("Prendre une photo")} leftIcon={<Camera className="size-4" aria-hidden />}>
              {onNote ? "Photo" : "Prendre une photo"}
            </Button>
          )}
        </PhotoInput>
      )}
      {!full && (
        <PhotoInput onFiles={onFiles}>
          {(open) => (
            <Button variant="outline" size="touch" className="min-w-0 flex-1 px-2" isLoading={busy} loadingText="Envoi…" onClick={open} aria-label={named("Ajouter une image")} leftIcon={<ImagePlus className="size-4" aria-hidden />}>
              {onNote ? "Image" : "Ajouter une image"}
            </Button>
          )}
        </PhotoInput>
      )}
      {onNote && (
        <Button variant="outline" size="touch" className="min-w-0 flex-1 px-2" onClick={onNote} aria-label={named("Notes")} leftIcon={<StickyNote className="size-4" aria-hidden />}>
          Note
        </Button>
      )}
    </div>
  );
}

export function AddPhotos({ requestId, kind, already, about, onNote }: { requestId: number; kind: PhotoKind; already: number; about: string; onNote?: () => void }) {
  const flash = useFlash();
  const { sending, room, send } = useSendPhotos(requestId, kind, already);
  const full = room <= 0 && !sending.length;
  if (full && !onNote) return null;
  return (
    <PhotoButtons
      busy={sending.length > 0}
      about={about}
      onNote={onNote}
      full={full}
      onFiles={async (files) => {
        const sent = await send(files);
        if (sent) flash("success", `${about} : ${plural(sent, "photo")} ajoutée${sent > 1 ? "s" : ""}.`);
      }}
    />
  );
}

export function PhotoThumbs({ photos, max = PHOTOS_PER_REQUEST, className }: { photos?: readonly PhotoMark[]; max?: number; className?: string }) {
  if (!photos?.length) return null;
  const ordered = inOrder(photos);
  const shown = ordered.slice(-max);
  const left = ordered.length - shown.length;
  return (
    <span role="img" aria-label={plural(ordered.length, "photo")} className={cn("flex shrink-0 gap-1.5", className)}>
      {shown.map((photo, i) => (
        <span key={photo.id} className="relative size-11 overflow-hidden rounded-lg border border-border bg-surface-hover">
          <img src={requestPhotoUrl(photo.id)} alt="" loading="lazy" decoding="async" className="size-full object-cover" />
          {left > 0 && i === shown.length - 1 && <span className="absolute inset-0 grid place-items-center bg-black/55 text-xs font-semibold text-white">+{left}</span>}
        </span>
      ))}
    </span>
  );
}

export const PHOTO_TILE = "relative aspect-square overflow-hidden rounded-lg border border-border bg-surface-hover";
export const PHOTO_GRID = "grid grid-cols-3 gap-2 sm:grid-cols-4";

export function RemoveButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} aria-label={label} className="focus-ring absolute right-1 top-1 grid size-7 place-items-center rounded-full bg-black/60 text-white hover:bg-black/80">
      <X className="size-4" aria-hidden />
    </button>
  );
}

export function PhotoPicker({ files, onChange, title = "Photo du problème", required = false, already = 0, max }: { files: readonly File[]; onChange: (files: File[]) => void; title?: string; required?: boolean; already?: number; max?: number }) {
  const { room, choose } = usePhotoChoice(already + files.length, max);
  const [previews, setPreviews] = useState<string[]>([]);
  useEffect(() => {
    const urls = files.map((file) => URL.createObjectURL(file));
    setPreviews(urls);
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, [files]);
  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-1.5 text-sm font-medium text-fg-secondary">
        {title} <span className="font-normal text-fg-muted">({required ? "obligatoire" : "facultatif"})</span>
      </legend>
      {previews.length > 0 && (
        <ul className={PHOTO_GRID}>
          {previews.map((url, i) => (
            <li key={url} className={PHOTO_TILE}>
              <img src={url} alt={`Photo ${i + 1}`} className="size-full object-cover" />
              <RemoveButton label={`Retirer la photo ${i + 1}`} onClick={() => onChange(files.filter((_, n) => n !== i))} />
            </li>
          ))}
        </ul>
      )}
      {room > 0 && <PhotoButtons onFiles={(more) => onChange([...files, ...choose(more)])} />}
    </fieldset>
  );
}

export function RequestPhotos({ requestId, known = [], kinds = ["problem", "proof"], only = false, className }: { requestId: number; known?: readonly RequestPhotoMark[]; kinds?: readonly PhotoKind[]; only?: boolean; className?: string }) {
  const flash = useFlash();
  const [photos, setPhotos] = useState<RequestPhoto[] | null>(null);

  const load = useCallback(async () => {
    const res = await requestPhotos(requestId);
    setPhotos(res.success ? res.data.photos : []);
  }, [requestId]);

  useEffect(() => {
    void load();
  }, [load]);

  const remove = async (photo: RequestPhoto) => {
    setPhotos((prev) => prev?.filter((p) => p.id !== photo.id) ?? null);
    const res = await removePhoto(photo.id);
    if (!res.success) {
      flash("danger", res.error || "Impossible de retirer la photo.");
      await load();
    }
  };

  const groups = (Object.keys(PHOTO_KINDS) as PhotoKind[]).filter((kind) => kinds.includes(kind) || (!only && (photos ?? known).some((p) => p.kind === kind)));
  return (
    <div className={cn("flex flex-col gap-4", className)}>
      {groups.map((kind) => (
        <PhotoGroup key={kind} requestId={requestId} kind={kind} photos={photos?.filter((p) => p.kind === kind) ?? null} expected={known.filter((p) => p.kind === kind).length} total={(photos ?? known).length} onAdded={load} onRemove={remove} />
      ))}
    </div>
  );
}

function PhotoGroup({
  requestId,
  kind,
  photos,
  expected,
  total,
  onAdded,
  onRemove,
}: {
  requestId: number;
  kind: PhotoKind;
  photos: RequestPhoto[] | null;
  expected: number;
  total: number;
  onAdded: () => Promise<void>;
  onRemove: (photo: RequestPhoto) => Promise<void>;
}) {
  const reduce = useReducedMotion();
  const id = useId();
  const [dragging, setDragging] = useState(false);
  const { sending, room, send } = useSendPhotos(requestId, kind, total);
  const add = async (files: File[]) => {
    await send(files);
    await onAdded();
  };
  const name = PHOTO_KINDS[kind];
  const count = photos?.length ?? expected;
  const appear = { initial: { opacity: 0, scale: reduce ? 1 : 0.9 }, animate: { opacity: 1, scale: 1 }, exit: { opacity: 0, scale: reduce ? 1 : 0.9 } };

  return (
    <section
      aria-labelledby={`${id}-title`}
      className={cn("flex flex-col gap-2 rounded-xl transition-colors", dragging && "bg-brand-subtle outline-2 outline-dashed outline-brand")}
      onDragOver={(e) => {
        if (room <= 0 || !e.dataTransfer.types.includes("Files")) return;
        e.preventDefault();
        setDragging(true);
      }}
      onDragLeave={(e) => !e.currentTarget.contains(e.relatedTarget as Node) && setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        void add([...e.dataTransfer.files]);
      }}
    >
      <h3 id={`${id}-title`} className="text-sm font-medium text-fg">
        Photos · {name} <span className="font-normal text-fg-muted">{count > 0 && `(${count})`}</span>
      </h3>

      {photos === null && expected > 0 && (
        <SkeletonRegion label="Chargement des photos…" className={PHOTO_GRID}>
          {times(expected, (i) => (
            <span key={i} className="min-w-0">
              <Skeleton className="aspect-square rounded-lg" />
              <span className="mt-1 block text-xs">
                <SkeletonText className="w-4/5" />
                <SkeletonText className="w-3/5" />
              </span>
            </span>
          ))}
        </SkeletonRegion>
      )}
      {photos && (photos.length > 0 || sending.length > 0) && (
        <ul className={PHOTO_GRID}>
          <AnimatePresence initial={false}>
            {photos.map((photo, i) => (
              <motion.li key={photo.id} layout={!reduce} {...appear} className="min-w-0">
                <div className={PHOTO_TILE}>
                  <a href={requestPhotoUrl(photo.id)} target="_blank" rel="noopener noreferrer" className="focus-ring block size-full" aria-label={`${name} : ouvrir la photo ${i + 1} en grand`}>
                    <img src={requestPhotoUrl(photo.id)} alt="" loading="lazy" className="size-full object-cover" />
                  </a>
                  {photo.removable && <RemoveButton label={`${name} : retirer la photo ${i + 1}`} onClick={() => void onRemove(photo)} />}
                </div>
                <p className="mt-1 text-xs text-fg-muted">
                  {photo.by && <span className="block truncate text-fg-secondary">{photo.by}</span>}
                  <time dateTime={photo.created_at} title={formatDateTime(photo.created_at)} className="tabular-nums">
                    {formatDate(photo.created_at).slice(0, 5)} · {formatTime(photo.created_at)}
                  </time>
                </p>
              </motion.li>
            ))}
            {sending.map((s) => (
              <motion.li key={s.key} layout={!reduce} {...appear} className={PHOTO_TILE} aria-label="Photo en cours d’envoi">
                <img src={s.preview} alt="" className="size-full object-cover opacity-50" />
                <span className="absolute inset-0 grid place-items-center">
                  <Loader2 className="size-6 animate-spin text-fg" aria-hidden />
                </span>
              </motion.li>
            ))}
          </AnimatePresence>
        </ul>
      )}
      {room > 0 && <PhotoButtons about={name} onFiles={(files) => void add(files)} />}
      <p className="sr-only" aria-live="polite">
        {sending.length ? `Envoi de ${plural(sending.length, "photo")}…` : ""}
      </p>
    </section>
  );
}

export function RequestPhotosDisclosure({ requestId, photos }: { requestId: number; photos?: readonly RequestPhotoMark[] }) {
  const [open, setOpen] = useState(false);
  return (
    <details className="group mt-2" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary className="focus-ring inline-flex h-9 cursor-pointer list-none items-center gap-1.5 rounded-lg px-1 text-sm font-medium text-fg-secondary hover:text-fg [&::-webkit-details-marker]:hidden">
        <Camera className="size-4" aria-hidden />
        Photos{photos?.length ? ` (${photos.length})` : ""}
      </summary>
      {open && <RequestPhotos requestId={requestId} known={photos} className="mt-1" />}
    </details>
  );
}
