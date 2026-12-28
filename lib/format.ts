import { formatDate, formatTime, hotelDayNumber } from "@/lib/datetime";

export { DAY_MS, pad2 } from "@/lib/datetime";

export interface IncidentDate {
  formatted: string;
  time: string;
  relative: string;
  full: string;
}

const RECENT: IncidentDate = { formatted: "Récent", time: "", relative: "À l’instant", full: "Récent" };

export function formatIncidentDate(dateStr?: string | null): IncidentDate {
  if (!dateStr) return RECENT;
  const d = new Date(dateStr);
  if (Number.isNaN(d.getTime())) return RECENT;

  const diffDays = hotelDayNumber(Date.now()) - hotelDayNumber(d);
  let relative = "Aujourd’hui";
  if (diffDays < 0) relative = "Planifiée";
  else if (diffDays === 1) relative = "Hier";
  else if (diffDays > 1 && diffDays < 30) relative = `il y a ${diffDays} j`;
  else if (diffDays >= 30 && diffDays < 365) relative = `il y a ${Math.floor(diffDays / 30)} mois`;
  else if (diffDays >= 365) {
    const years = Math.floor(diffDays / 365);
    relative = `il y a ${plural(years, "an")}`;
  }

  const formatted = formatDate(d);
  const time = formatTime(d);

  return { formatted, time, relative, full: `${formatted} • ${time}` };
}

export function plural(count: number, singular: string, pluralForm = `${singular}s`): string {
  return `${count} ${Math.abs(count) < 2 ? singular : pluralForm}`;
}

const DEPARTMENT_LABELS: Record<string, string> = {
  TECHNICAL: "Service technique",
  HOUSEKEEPING: "Gouvernance",
  FOOD_AND_BEVERAGE: "Restauration",
  CONCIERGE: "Conciergerie",
  SECURITY: "Sécurité",
  RECEPTION: "Réception",
  MANAGEMENT: "Direction",
  SPA_AND_WELLNESS: "Spa & thalasso",
  SALES_AND_MARKETING: "Commercial & marketing",
  FINANCE_AND_ACCOUNTING: "Finance & comptabilité",
  HUMAN_RESOURCES: "Ressources humaines",
};

export function departmentLabel(code?: string | null): string {
  if (!code) return "Non assignée";
  return (
    DEPARTMENT_LABELS[code.toUpperCase()] ??
    code
      .toLowerCase()
      .split("_")
      .map((w) => (w === "and" ? "&" : w.charAt(0).toUpperCase() + w.slice(1)))
      .join(" ")
  );
}

export function percent(part: number, total: number): string {
  if (!total) return "–";
  const pct = (part / total) * 100;
  if (part > 0 && pct < 1) return "<1 %";
  return `${Math.round(pct)} %`;
}
