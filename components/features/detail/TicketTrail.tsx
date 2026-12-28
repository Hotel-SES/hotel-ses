import type { Reclamation } from "@/utils/roomsData";
import { Avatar } from "@/components/ui/avatar";
import { Line, Lines, Section } from "@/components/features/PageParts";
import { avatarSrc } from "@/lib/avatar";
import { formatDate, formatDateTime, formatTime } from "@/lib/datetime";
import { kindWords } from "@/lib/request-kinds";

type Step = { label: string; did: string; at?: string | null; by?: { full_name: string; username?: string | null } | null; note?: string | null };

/**
 * Who did what on a request, in order, each with the employee who clicked and the time,
 * and what was done to resolve it.
 * A step without a name was done before names were recorded, or by an account with no
 * employee record.
 */
export function TicketTrail({ ticket }: { ticket: Reclamation }) {
  const all: Step[] = [
    { label: "Créée", did: `a créé ${kindWords(ticket.department).the}`, at: ticket.created_at, by: ticket.created_by },
    { label: "Prise en charge", did: "a pris en charge", at: ticket.acknowledged_at, by: ticket.acknowledged_by },
    { label: "Résolue", did: "a résolu", at: ticket.resolved_at, by: ticket.resolved_by, note: ticket.resolution_note },
    { label: "Rouverte", did: "a rouvert", at: ticket.reopened_at, by: ticket.reopened_by },
  ];
  const steps = all.filter((step) => step.at).sort((a, b) => Date.parse(a.at!) - Date.parse(b.at!));
  if (steps.length === 0) return null;

  return (
    <Section title="Suivi">
      <Lines>
        {steps.map((step) => (
          <Line
            key={step.label}
            lead={<Avatar src={step.by ? avatarSrc(step.by) : null} name={step.by?.full_name ?? ""} size="md" />}
            title={step.by?.full_name ?? step.label}
            detail={(step.by || step.note) && (
              <>
                {step.by && step.did}
                {step.note && <span className="mt-0.5 block whitespace-pre-line text-fg">{step.note}</span>}
              </>
            )}
            trailing={
              <time dateTime={step.at!} title={formatDateTime(step.at!)} className="shrink-0 text-sm tabular-nums text-fg-muted">
                {formatDate(step.at!).slice(0, 5)} · {formatTime(step.at!)}
              </time>
            }
          />
        ))}
      </Lines>
    </Section>
  );
}
