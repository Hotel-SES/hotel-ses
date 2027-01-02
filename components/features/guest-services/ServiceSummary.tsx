import { Clock, Crown } from "lucide-react";
import { ToneBadge } from "@/components/features/StatusBadges";
import { Badge } from "@/components/ui/badge";
import { formatDate, formatTime, hotelDayNumber } from "@/lib/datetime";
import { GUEST_LEVELS, periodOf, type GuestLevel, type GuestService } from "@/lib/guest-services";
import { cn } from "@/lib/utils";

export function LevelBadge({ level }: { level: GuestLevel }) {
  if (level === "STANDARD") return null;
  if (level === "VIP") return <ToneBadge tone="warning">{GUEST_LEVELS.VIP.label}</ToneBadge>;
  return (
    <Badge variant="solid" tone="warning">
      <Crown className="size-3.5" aria-hidden />
      <span>{GUEST_LEVELS.TOP_VIP.label}</span>
    </Badge>
  );
}

export function dueText(dueAt: string, now: number): string {
  const days = hotelDayNumber(dueAt) - hotelDayNumber(now);
  const day = days === 0 ? "aujourd’hui" : days === 1 ? "demain" : `le ${formatDate(dueAt).slice(0, 5)}`;
  return `${day} à ${formatTime(dueAt)}`;
}

export function ServiceSummary({ service, type, now }: { service: GuestService; type: string; now: number }) {
  const late = periodOf(service.due_at, now) === "En retard";
  return (
    <>
      <span className="flex items-center justify-between gap-2">
        <span className="text-3xl font-semibold leading-none tabular-nums tracking-tight">
          <span className="sr-only">Chambre </span>
          {service.room.room_number}
        </span>
        <LevelBadge level={service.guest_level} />
      </span>
      <span className="mt-2 block font-medium">{type}</span>
      <span className={cn("mt-0.5 flex items-center gap-1.5 text-sm", late ? "font-medium text-danger" : "text-fg-secondary")}>
        <Clock className="size-4 shrink-0" aria-hidden />
        <span>
          {late ? "En retard, prévu " : "Prêt pour "}
          <time dateTime={service.due_at}>{dueText(service.due_at, now)}</time>
        </span>
      </span>
      <span className="mt-2 block whitespace-pre-line break-words text-sm">{service.note}</span>
      {service.created_by && <span className="mt-1.5 block text-sm text-fg-muted">Demandé par {service.created_by.full_name}</span>}
    </>
  );
}
