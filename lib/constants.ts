/** Departments a ticket can be routed to from the dispatch forms. */
export const DISPATCH_DEPARTMENTS = [
  { value: "TECHNICAL", label: "Service technique" },
  { value: "HOUSEKEEPING", label: "Gouvernance" },
  { value: "FOOD_AND_BEVERAGE", label: "Restauration" },
  { value: "CONCIERGE", label: "Conciergerie & réception" },
  { value: "SECURITY", label: "Sécurité" },
] as const;

export type ShiftType = "MORNING" | "EVENING" | "NIGHT" | "OFF";

export const SHIFT_LABELS: Record<ShiftType, { label: string; time: string; tone: "info" | "warning" | "special" | "neutral" }> = {
  MORNING: { label: "Matin", time: "07:00 – 15:00", tone: "info" },
  EVENING: { label: "Soir", time: "15:00 – 23:00", tone: "warning" },
  NIGHT: { label: "Nuit", time: "23:00 – 07:00", tone: "special" },
  OFF: { label: "Repos", time: "Jour de repos", tone: "neutral" },
};

