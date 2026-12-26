import { FAULT_SERVICE, WORKSPACES } from "./workspaces";

/**
 * The three kinds of request, told apart by the service they go to: an intervention for
 * maintenance, a demande for the gouvernante, a réclamation (a client complains) for any other.
 * Each has its page in the menu. Plain module: the server, the pages and the tests.
 */
export type RequestKind = "complaint" | "intervention" | "demand";

/** All three words are feminine, so the same sentences fit each; `the`: with its article. */
export const REQUEST_KINDS: Record<RequestKind, { label: string; plural: string; one: string; many: string; the: string; hint: string; path: string; /** Usual answers to « Ce qui a été fait ». */ done: readonly string[]; doneExample: string }> = {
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

/** The words for a request of this service. */
export const kindWords = (department: string) => REQUEST_KINDS[requestKind(department)];

/** The service a new request of this kind starts on: reception follows up a complaint unless told otherwise. */
export function firstServiceOf(kind: RequestKind, services: readonly { value: string }[]): string | undefined {
  const own = services.filter((s) => requestKind(s.value) === kind);
  return (own.find((s) => s.value === "RECEPTION") ?? own[0])?.value;
}

/** How many are not resolved yet, per type. */
export function countOpenByKind(tickets: readonly { department: string; status: string }[]): Record<RequestKind, number> {
  const counts = { complaint: 0, intervention: 0, demand: 0 };
  for (const t of tickets) if (t.status !== "RESOLVED") counts[requestKind(t.department)]++;
  return counts;
}
