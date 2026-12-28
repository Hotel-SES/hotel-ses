"use client";

import { useSyncExternalStore } from "react";
import { Globe } from "lucide-react";
import { formatUtcOffset, hotelOffsetMinutes } from "@/lib/datetime";
import { cn } from "@/lib/utils";

function readZones(): string | null {
  const now = Date.now();
  const device = -new Date(now).getTimezoneOffset();
  const hotel = hotelOffsetMinutes(now);
  return device === hotel ? null : `${hotel}|${device}`;
}
const noSubscribe = () => () => {};

export function HotelTimeNote({ inline = false, className }: { inline?: boolean; className?: string }) {
  const zones = useSyncExternalStore(noSubscribe, readZones, () => null);
  if (!zones) return null;
  const [hotel, device] = zones.split("|").map(Number);
  const text = `Heures de l’hôtel (${formatUtcOffset(hotel)})`;
  const detail = `Les heures sont celles de l’hôtel (${formatUtcOffset(hotel)}), pas celles de cet appareil (${formatUtcOffset(device)}).`;
  if (inline)
    return (
      <span className={className} title={detail}>
        {" · "}
        {text}
      </span>
    );
  return (
    <p className={cn("flex items-start gap-1.5 text-xs text-fg-muted", className)}>
      <Globe className="mt-px size-3.5 shrink-0" aria-hidden />
      {detail}
    </p>
  );
}
