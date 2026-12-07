import type { Role } from "./roles";

/**
 * The guided tour shown once to each person (components/app/ProductTour.tsx): what
 * their role is for, then the shell's parts one by one. A step points at an element
 * marked `data-tour="<target>"`; one whose element is not on screen (no + button for
 * this role, the phone's menu on a computer) is skipped. Plain module: tested.
 */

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
  reception: "Les chambres, les demandes des clients, les arrivées et les départs.",
  rh: "Le personnel, l’emploi du temps et les absences de chaque service.",
  gm: "Le tableau de bord, les analyses, et tout l’hôtel en un coup d’œil.",
  maintenance: "Les demandes de votre service : prenez-les en charge, résolvez-les, ajoutez des photos.",
  housekeeping: "Les chambres à nettoyer et les demandes de votre service.",
  staff: "Vos horaires, vos rappels et vos messages.",
  it: "Les comptes, les accès et les droits de chacun.",
  marketing: "Le calendrier marketing, ses événements et vos messages.",
  admin: "Tout l’hôtel : les comptes, la configuration et le journal d’activité.",
};

/** The tour of a role, in order. */
export function tourSteps(role: Role, name: string): TourStep[] {
  const first = name.trim().split(/\s+/)[0] ?? "";
  return [
    { target: null, title: `Bienvenue${first ? `, ${first}` : ""}`, body: `${ROLE_INTRO[role]} Voici l’essentiel en quelques étapes.` },
    { target: "menu", title: "Vos pages", body: "Tout ce que votre accès ouvre. Sur un téléphone, « Menu » en bas de l’écran." },
    { target: "search", title: "Rechercher", body: "Une chambre, une demande, une page ou une personne : tapez quelques lettres. Sur un ordinateur, Ctrl K ou « / »." },
    { target: "messages", title: "Messages", body: "Écrivez à un collègue, à un groupe ou à votre service." },
    { target: "calendar", title: "Calendrier", body: "Vos horaires, vos rappels et les événements de l’hôtel." },
    { target: "bell", title: "Notifications", body: "Une demande qu’on vous confie, un changement d’horaire, un rappel : tout arrive ici." },
    { target: "fab", title: "Le bouton +", body: "Créez une demande en deux gestes, depuis n’importe quelle page." },
    { target: null, title: "C’est parti", body: "Revoir cette visite à tout moment : cherchez « Visite guidée »." },
  ];
}
