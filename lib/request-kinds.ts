import { FAULT_SERVICE, WORKSPACES } from "./workspaces";

export type RequestKind = "complaint" | "intervention" | "demand";

export const REQUEST_KINDS: Record<RequestKind, { label: string; plural: string; one: string; many: string; the: string; hint: string; path: string; done: readonly string[]; doneExample: string }> = {
  complaint: { label: "Réclamation", plural: "Réclamations", one: "réclamation", many: "réclamations", the: "la réclamation", hint: "Un client se plaint", path: "/reclamations", done: ["Réglé avec le client", "Geste commercial", "Excuses présentées"], doneExample: "ex. table changée, le client est satisfait" },
  intervention: { label: "Intervention", plural: "Interventions", one: "intervention", many: "interventions", the: "l’intervention", hint: "Pour la maintenance", path: "/interventions", done: ["Réparé", "Pièce remplacée", "Réglage fait", "Aucun défaut trouvé"], doneExample: "ex. joint du robinet remplacé" },
  demand: { label: "Demande", plural: "Demandes", one: "demande", many: "demandes", the: "la demande", hint: "Pour la gouvernante", path: "/demandes", done: ["Livré en chambre", "Nettoyage fait", "Vu avec le client"], doneExample: "ex. deux serviettes livrées" },
};

export const KIND_ORDER: readonly RequestKind[] = ["complaint", "intervention", "demand"];

export const ALL_KINDS = "Réclamations, interventions et demandes";

export function requestKind(department: string): RequestKind {
  if (department === FAULT_SERVICE) return "intervention";
  if (department === WORKSPACES.housekeeping.department) return "demand";
  return "complaint";
}

export const kindWords = (department: string) => REQUEST_KINDS[requestKind(department)];

export function firstServiceOf(kind: RequestKind, services: readonly { value: string }[]): string | undefined {
  const own = services.filter((s) => requestKind(s.value) === kind);
  return (own.find((s) => s.value === "RECEPTION") ?? own[0])?.value;
}

export function countOpenByKind(tickets: readonly { department: string; status: string }[]): Record<RequestKind, number> {
  const counts = { complaint: 0, intervention: 0, demand: 0 };
  for (const t of tickets) if (t.status !== "RESOLVED") counts[requestKind(t.department)]++;
  return counts;
}
