import { hotelInitial, hotelLogoUrl, type HotelIdentity } from "@/lib/hotel";
import { cn } from "@/lib/utils";

export function HotelLogo({ hotel, className }: { hotel: Pick<HotelIdentity, "name" | "logo_path">; className?: string }) {
  const src = hotelLogoUrl(hotel);
  if (src) return <img src={src} alt={`Logo de ${hotel.name}`} className={cn("shrink-0 bg-surface object-contain ring-1 ring-border", className)} />;
  const initial = hotelInitial(hotel.name);
  return (
    <span role="img" aria-label={hotel.name} className={cn("inline-flex shrink-0 items-center justify-center bg-brand-subtle font-semibold text-brand ring-1 ring-border", className)}>
      <span aria-hidden>{initial}</span>
    </span>
  );
}
