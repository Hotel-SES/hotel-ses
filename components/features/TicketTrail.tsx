import type { Reclamation } from "@/utils/roomsData";
import { Avatar } from "@/components/ui/avatar";
import { avatarSrc } from "@/lib/avatar";
import { formatDateTime } from "@/lib/datetime";

type Step = { label: string; at?: string | null; staffId?: number | null; name?: string | null; username?: string | null };

/**
 * Who did what on a request: created, reopened, taken in charge, resolved, each with
 * the employee who clicked and the time, in order. A step without a name was done before names
 * were recorded, or by an account with no employee record.
 */
export function TicketTrail({ ticket }: { ticket: Reclamation }) {
  const steps: Step[] = [
    { label: "Créée", at: ticket.created_at, staffId: ticket.created_by_staff_id, name: ticket.created_by?.full_name, username: ticket.created_by?.username },
    { label: "Prise en charge", at: ticket.acknowledged_at, staffId: ticket.acknowledged_by_staff_id, name: ticket.acknowledged_by?.full_name, username: ticket.acknowledged_by?.username },
    { label: "Résolue", at: ticket.resolved_at, staffId: ticket.resolved_by_staff_id, name: ticket.resolved_by?.full_name, username: ticket.resolved_by?.username },
    { label: "Rouverte", at: ticket.reopened_at, staffId: ticket.reopened_by_staff_id, name: ticket.reopened_by?.full_name, username: ticket.reopened_by?.username },
  ]
    .filter((step) => step.at)
    .sort((a, b) => Date.parse(a.at!) - Date.parse(b.at!));
  if (steps.length === 0) return null;

  return (
    <section aria-label="Suivi de la demande" className="rounded-lg border border-border bg-surface-hover/50 p-3">
      <h3 className="text-xs font-medium text-fg-muted">Suivi</h3>
      <ol className="mt-2 flex flex-col gap-2.5">
        {steps.map((step) => (
          <li key={step.label} className="flex items-center gap-2.5 text-sm">
            <Avatar src={step.name ? avatarSrc({ username: step.username, staffId: step.staffId }) : null} name={step.name ?? ""} />
            <span className="min-w-0">
              <span className="block truncate text-fg">
                {step.label}
                {step.name ? ` par ${step.name}` : ""}
              </span>
              <span className="block text-xs text-fg-muted">{formatDateTime(step.at!)}</span>
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}
