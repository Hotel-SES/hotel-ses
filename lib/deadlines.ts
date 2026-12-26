import type { Reclamation } from "@/utils/roomsData";
import { TICKET_PRIORITY } from "./tickets";

/**
 * The deadlines the hotel sets (Configuration › Délais), in minutes: one per priority, how
 * long after a deadline the direction is alerted, and the problems with a time of their
 * own. The database applies them (request_resolve_within, escalate_overdue_requests).
 */
export type DeadlineKey = "emergency" | "high" | "standard" | "direction";
export type Deadlines = Record<DeadlineKey, number> & { problems: { id: number; minutes: number }[] };

/** The priorities, the shortest time first. */
export const DEADLINE_PRIORITY = { emergency: "EMERGENCY", high: "HIGH", standard: "STANDARD" } as const satisfies Partial<Record<DeadlineKey, Reclamation["priority"]>>;

/** « Urgente », « Alerte à la direction ». */
export const deadlineName = (key: DeadlineKey) => (key === "direction" ? "Alerte à la direction" : TICKET_PRIORITY[DEADLINE_PRIORITY[key]].label);

/** The times on offer. */
export const DEADLINE_CHOICES: readonly number[] = [10, 15, 20, 30, 45, 60, 90, 120, 180, 240, 360, 480, 720, 1440, 2880, 4320];

/** "20 min", "1 h 30", "2 j": exact, unlike lateFor. */
export function delayLabel(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  if (minutes >= 48 * 60 && minutes % (24 * 60) === 0) return `${minutes / (24 * 60)} j`;
  const rest = minutes % 60;
  return `${Math.floor(minutes / 60)} h${rest ? ` ${String(rest).padStart(2, "0")}` : ""}`;
}

/** What `key` may become: a more urgent priority never has more time than a less urgent one. The current time stays on offer. */
export function deadlineChoices(key: DeadlineKey | "problem", now: Deadlines, current?: number): number[] {
  const least = key === "high" ? now.emergency : key === "standard" ? now.high : 0;
  const most = key === "emergency" ? now.high : key === "high" ? now.standard : Infinity;
  const choices = DEADLINE_CHOICES.filter((m) => m >= least && m <= most);
  if (current !== undefined && !choices.includes(current)) choices.push(current);
  return choices.sort((a, b) => a - b);
}
