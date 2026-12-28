import { ArrowUp, CircleCheck, CircleDot, Clock, Crown, Eye, OctagonAlert, type LucideIcon } from "lucide-react";
import { Badge, type BadgeTone } from "@/components/ui/badge";
import type { Reclamation } from "@/utils/roomsData";
import type { Tone } from "@/lib/rooms";
import { TICKET_PRIORITY, TICKET_STATUS } from "@/lib/tickets";
import { cn } from "@/lib/utils";

const TO_BADGE: Record<Tone, BadgeTone> = {
  neutral: "neutral",
  info: "neutral",
  special: "neutral",
  success: "success",
  warning: "warning",
  danger: "danger",
};

export function ToneBadge({ tone, children, dot = true, icon: Icon }: { tone: Tone; children: React.ReactNode; dot?: boolean; icon?: LucideIcon }) {
  return (
    <Badge tone={TO_BADGE[tone]} dot={dot && !Icon} className={cn("whitespace-nowrap", Icon && "gap-1 pl-2")}>
      {Icon ? (
        <>
          <Icon className="size-3.5 shrink-0" aria-hidden />
          {children}
        </>
      ) : (
        children
      )}
    </Badge>
  );
}

// a shape per state as well as a colour, for colour-blind readers and quick scanning
const STATUS_ICON: Record<Reclamation["status"], LucideIcon> = {
  OPEN: CircleDot,
  ACKNOWLEDGED: Eye,
  IN_PROGRESS: Clock,
  RESOLVED: CircleCheck,
};
const PRIORITY_ICON: Partial<Record<Reclamation["priority"], LucideIcon>> = { EMERGENCY: OctagonAlert, HIGH: ArrowUp };


/** Marks the chef de service, wherever people are listed. */
export function ChefBadge() {
  return (
    <span title="Chef de service" className="inline-flex shrink-0 items-center gap-1 rounded-full bg-brand-subtle px-2 text-xs font-medium leading-5 text-brand">
      <Crown className="size-3" aria-hidden />
      Chef
    </span>
  );
}

export function TicketStatusBadge({ status }: { status: Reclamation["status"] }) {
  const s = TICKET_STATUS[status] ?? { label: status, tone: "neutral" as Tone };
  return (
    <ToneBadge tone={s.tone} icon={STATUS_ICON[status]}>
      {s.label}
    </ToneBadge>
  );
}

export function PriorityBadge({ priority }: { priority: Reclamation["priority"] }) {
  const p = TICKET_PRIORITY[priority] ?? { label: priority, tone: "neutral" as Tone };
  return (
    <ToneBadge tone={p.tone} dot={false} icon={PRIORITY_ICON[priority]}>
      {p.label}
    </ToneBadge>
  );
}
