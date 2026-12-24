import { FAULT_SERVICE, WORKSPACES } from "./workspaces";

/**
 * The three kinds of request, told apart by the service they go to: an intervention for
 * maintenance, a demande for the gouvernante, a réclamation (a client complains) for any other.
 * « Requête » names them all. Plain module: the server, the pages and the tests.
 */
export type RequestKind = "complaint" | "intervention" | "demand";

/** All three words are feminine, so the same sentences fit each; `the`: with its article. */
export const REQUEST_KINDS: Record<RequestKind, { label: string; plural: string; one: string; many: string; the: string }> = {
  complaint: { label: "Réclamation", plural: "Réclamations", one: "réclamation", many: "réclamations", the: "la réclamation" },
  intervention: { label: "Intervention", plural: "Interventions", one: "intervention", many: "interventions", the: "l’intervention" },
  demand: { label: "Demande", plural: "Demandes", one: "demande", many: "demandes", the: "la demande" },
};

export const KIND_ORDER: readonly RequestKind[] = ["complaint", "intervention", "demand"];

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
