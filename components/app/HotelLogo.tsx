import { hotelLogoUrl, type HotelIdentity } from "@/lib/hotel";
import { cn } from "@/lib/utils";

/**
 * The hotel's logo (Paramètres › Hôtel), or its initial on a tile when it has none.
 * Size and corners come from `className` (e.g. "size-8 rounded-lg").
 */
export function HotelLogo({ hotel, className }: { hotel: Pick<HotelIdentity, "name" | "logo_path">; className?: string }) {
  const src = hotelLogoUrl(hotel);
  if (src) return <img src={src} alt={`Logo de ${hotel.name}`} className={cn("shrink-0 bg-surface object-contain ring-1 ring-border", className)} />;
  const initial = hotel.name.replace(/^(h[oô]tel|the)\s+/i, "").trim().charAt(0).toUpperCase() || "H";
  return (
    <span role="img" aria-label={hotel.name} className={cn("inline-flex shrink-0 items-center justify-center bg-brand-subtle font-semibold text-brand ring-1 ring-border", className)}>
      <span aria-hidden>{initial}</span>
    </span>
  );
}
