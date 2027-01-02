"use client";

import { PHOTO_GRID, PHOTO_TILE, RemoveButton } from "@/components/features/RequestPhotos";
import { servicePhotoUrl } from "@/lib/guest-services";
import { inOrder, type PhotoMark } from "@/lib/photos";
import { cn } from "@/lib/utils";

export function ServicePhotos({ photos, large = false, onRemove }: { photos: readonly PhotoMark[]; large?: boolean; onRemove?: (id: number) => void }) {
  return (
    <ul className={large && photos.length < 3 ? "grid gap-2" : PHOTO_GRID}>
      {inOrder(photos).map((photo, i) => (
        <li key={photo.id} className={cn(PHOTO_TILE, large && photos.length < 3 && "aspect-[4/3]")}>
          <a href={servicePhotoUrl(photo.id)} target="_blank" rel="noopener noreferrer" className="focus-ring block size-full" aria-label={`Ouvrir la photo ${i + 1} en grand`}>
            <img src={servicePhotoUrl(photo.id)} alt="" className="size-full object-cover" />
          </a>
          {onRemove && <RemoveButton label={`Retirer la photo ${i + 1}`} onClick={() => onRemove(photo.id)} />}
        </li>
      ))}
    </ul>
  );
}
