import type { Role } from "./roles";

/**
 * The guided tour shown once to each person (components/app/ProductTour.tsx): what
 * their role is for, then the shell's parts one by one. A step points at an element
 * marked `data-tour="<target>"`; one whose element is not on screen (no + button for
 * this role, the phone's menu on a computer) is skipped. Plain module: tested.
 */

/**
 * Whether the tour is offered at all: the server setting PRODUCT_TOUR, off unless
 * it says on (« on », « true » or « 1 »). Off, nobody sees it and the search has no
 * « Visite guidée ». Read by the app's layout on the server, for every request.
 */
export function tourEnabled(setting: string | undefined): boolean {
  return ["on", "true", "1"].includes((setting ?? "").trim().toLowerCase());
}

/** Bump to show the tour again to everyone (when it changes a lot). */
export const TOUR_VERSION = 1;
/** Where « seen » is kept, per person on this device. */
export const tourKey = (who: string) => `hotel-ses:tour:v${TOUR_VERSION}:${who}`;
/** Sent on window to start the tour again (from the search). */
export const TOUR_EVENT = "hotel-ses:tour";

export interface TourStep {
  /** `data-tour` of the element shown; null: a card in the middle of the screen. */
  target: string | null;
  title: string;
  body: string;
}

const ROLE_INTRO: Record<Role, string> = {
  reception: "Les chambres, les réclamations, les interventions, les demandes, les arrivées et les départs.",
  rh: "Le personnel, l’emploi du temps et les absences de chaque service.",
  gm: "Le tableau de bord, les analyses, et tout l’hôtel en un coup d’œil.",
  maintenance: "Les interventions : prenez-les en charge, résolvez-les, ajoutez des photos.",
  housekeeping: "Les chambres à nettoyer, les demandes de la réception et vos interventions à la maintenance.",
  staff: "Vos horaires, vos rappels et vos messages.",
  it: "Les comptes, les accès et les droits de chacun.",
  marketing: "Le calendrier marketing, les sites d’avis et vos messages.",
  admin: "Tout l’hôtel : les comptes, la configuration et le journal d’activité.",
};

/** The tour of a role, in order. */
export function tourSteps(role: Role, name: string): TourStep[] {
  const first = name.trim().split(/\s+/)[0] ?? "";
  return [
    { target: null, title: `Bienvenue${first ? `, ${first}` : ""}`, body: `${ROLE_INTRO[role]} Voici l’essentiel en quelques étapes.` },
    { target: "menu", title: "Vos pages", body: "Tout ce que votre accès ouvre. Sur un téléphone, « Menu » en haut à droite." },
    { target: "search", title: "Rechercher", body: "Une chambre, un problème, une page ou une personne : tapez quelques lettres. Sur un ordinateur, Ctrl K ou « / »." },
    { target: "messages", title: "Messages", body: "Écrivez à un collègue, à un groupe ou à votre service." },
    { target: "calendar", title: "Calendrier", body: "Vos horaires, vos rappels et les événements de l’hôtel." },
    { target: "bell", title: "Notifications", body: "Un travail qu’on vous confie, un changement d’horaire, un rappel : tout arrive ici." },
    { target: "fab", title: "Le bouton +", body: "Créez une réclamation, une intervention ou une demande en deux gestes, depuis n’importe quelle page." },
    { target: null, title: "C’est parti", body: "Revoir cette visite à tout moment : cherchez « Visite guidée »." },
  ];
}

/** A part of the screen, in pixels from the top left. */
export type TourRect = { top: number; left: number; width: number; height: number };
export type TourBox = { width: number; height: number };

/** Space kept between the card and the screen's edge, and between the card and the part. */
export const EDGE = 16;
const GAP = 12;

/**
 * Where the card goes: under the part, else above it, else beside it (right, then
 * left), else in the middle; always whole on screen. A part taller than the screen
 * (a long menu) leaves no room above or below, so the card sits beside it.
 */
export function placeCard(part: TourRect | null, card: TourBox, screen: TourBox): { top: number; left: number } {
  const clamp = (v: number, min: number, max: number) => Math.min(Math.max(v, min), Math.max(min, max));
  const middle = { top: clamp((screen.height - card.height) / 2, EDGE, screen.height - card.height - EDGE), left: clamp((screen.width - card.width) / 2, EDGE, screen.width - card.width - EDGE) };
  if (!part) return middle;
  const bottom = part.top + part.height;
  const right = part.left + part.width;
  const across = clamp(part.left + part.width / 2 - card.width / 2, EDGE, screen.width - card.width - EDGE);
  const along = clamp(part.top, EDGE, screen.height - card.height - EDGE);
  if (bottom + GAP + card.height <= screen.height - EDGE) return { top: Math.max(bottom + GAP, EDGE), left: across };
  if (part.top - GAP - card.height >= EDGE) return { top: part.top - GAP - card.height, left: across };
  if (right + GAP + card.width <= screen.width - EDGE) return { top: along, left: Math.max(right + GAP, EDGE) };
  if (part.left - GAP - card.width >= EDGE) return { top: along, left: part.left - GAP - card.width };
  return middle;
}
