import { Camera } from "lucide-react";
import { lostPhotoUrl, type LostItem } from "@/lib/lost-items";

export function LostItemSummary({ item }: { item: LostItem }) {
  const photo = lostPhotoUrl(item);
  return (
    <span className="flex min-w-0 gap-3">
      <span className="grid size-14 shrink-0 place-items-center overflow-hidden rounded-lg bg-surface-hover text-fg-muted">{photo ? <img src={photo} alt="" loading="lazy" className="size-full object-cover" /> : <Camera className="size-5" aria-hidden />}</span>
      <span className="min-w-0 flex-1 text-sm">
        <span className="block break-words font-semibold">{item.object}</span>
        <span className="block break-words">
          <span className="text-fg-muted">Trouvé :</span> {item.found_where}
        </span>
        <span className="block break-words">
          <span className="text-fg-muted">Laissé :</span> {item.left_where}
        </span>
      </span>
    </span>
  );
}
