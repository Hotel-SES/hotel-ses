import type { Role } from "./roles";

export function tourEnabled(setting: string | undefined): boolean {
  return ["on", "true", "1"].includes((setting ?? "").trim().toLowerCase());
}

export const TOUR_VERSION = 1;
export const tourKey = (who: string) => `hotel-ses:tour:v${TOUR_VERSION}:${who}`;
export const TOUR_EVENT = "hotel-ses:tour";

export interface TourStep {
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

export function tourSteps(role: Role, name: string): TourStep[] {
  const first = name.trim().split(/\s+/)[0] ?? "";
  return [
    { target: null, title: `Bienvenue${first ? `, ${first}` : ""}`, body: `${ROLE_INTRO[role]} Voici l’essentiel en quelques étapes.` },
    { target: "menu", title: "Vos pages", body: "Tout ce que votre accès ouvre. Sur un téléphone, « Menu » en haut à droite." },
    { target: "search", title: "Rechercher", body: "Une chambre, un problème, une page ou une personne : tapez quelques lettres. Sur un ordinateur, Ctrl K ou « / »." },
    { target: "messages", title: "Messages", body: "Écrivez à un collègue, à un groupe ou à votre service." },
    { target: "calendar", title: "Calendrier", body: "Vos horaires, vos rappels et les événements de l’hôtel." },
    { target: "bell", title: "Notifications", body: "Un travail qu’on vous affecte, un changement d’horaire, un rappel : tout arrive ici." },
    { target: "fab", title: "Créer", body: "Une réclamation, une intervention ou une demande. Sur les autres pages, le bouton + fait la même chose." },
    { target: null, title: "C’est parti", body: "Revoir cette visite à tout moment : cherchez « Visite guidée »." },
  ];
}

export type TourRect = { top: number; left: number; width: number; height: number };
export type TourBox = { width: number; height: number };

export const EDGE = 16;
const GAP = 12;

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
