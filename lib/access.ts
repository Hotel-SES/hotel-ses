import { can, type Capability } from "./permissions";
import type { Role } from "./roles";

/**
 * The permissions of lib/permissions.ts, described for people: each capability with a
 * label, grouped by section of the app, and the level a role has in a section.
 * Read by the « Droits d’accès » page; it describes the rules, it does not set them.
 */

/** `read`: looking only. Every other capability changes something. */
const CAPABILITY_INFO: Record<Capability, { label: string; read?: true }> = {
  "dashboard.view": { label: "Ouvrir le tableau de bord", read: true },

  "analytics.view": { label: "Ouvrir les analyses", read: true },
  "analytics.rooms": { label: "Voir les tendances par chambre", read: true },
  "analytics.staff": { label: "Voir les effectifs par service", read: true },

  "rooms.view": { label: "Voir les chambres", read: true },
  "rooms.stay": { label: "Enregistrer une arrivée ou un départ" },
  "rooms.headcount": { label: "Modifier le nombre d’occupants" },
  "rooms.cleaning": { label: "Changer l’état de ménage" },
  "rooms.inventory": { label: "Ajouter, renuméroter ou supprimer une chambre ; les blocs ; régler le plan" },

  "requests.view": { label: "Voir les demandes", read: true },
  "requests.create": { label: "Créer une demande" },
  "requests.dispatch": { label: "Créer une demande depuis n’importe quelle page" },
  "requests.acknowledge": { label: "Prendre une demande en charge" },
  "requests.resolve": { label: "Marquer une demande résolue" },
  "requests.edit": { label: "Modifier une demande" },
  "requests.delete": { label: "Supprimer une demande" },

  "maintenance.work": { label: "Prendre en charge et résoudre les demandes du service technique" },
  "housekeeping.work": { label: "Prendre en charge et résoudre les demandes de la gouvernance" },

  "calendar.view": { label: "Son agenda : réunions et rappels, les siens ou laissés par un collègue" },
  "reminders.assign": { label: "Laisser un rappel dans l’agenda d’un collègue" },
  "events.manage": { label: "Créer et modifier tous les événements (un chef de service : créer pour le sien, modifier les siens)" },
  "marketing.view": { label: "Voir la couche Marketing du calendrier", read: true },

  "planning.view": { label: "Voir l’emploi du temps de tous les services (un chef de service : le sien)", read: true },
  "planning.edit": { label: "Planifier tous les services : horaires et absences (un chef de service : le sien)" },

  "messages.use": { label: "Écrire à ses collègues, créer un groupe, rejoindre un canal public" },
  "channels.manage": { label: "Créer un canal (public, ou pour un rôle ou un service)" },

  "staff.manage": { label: "Gérer l’annuaire, les horaires et les absences" },

  "accounts.manage": { label: "Gérer les comptes" },
  "access.view": { label: "Voir les droits d’accès", read: true },
  "audit.view": { label: "Voir le journal d’activité", read: true },
  "lists.manage": { label: "Configurer les services, les fonctions (et l’accès que chacune donne), les problèmes et les canaux" },
  "hotel.manage": { label: "Modifier la fiche de l’hôtel (nom, description, lieu, logo)" },
};

export interface AccessSection {
  id: string;
  label: string;
  capabilities: readonly Capability[];
}

/** Every capability belongs to exactly one section (checked by lib/access.test.ts). */
export const SECTIONS: readonly AccessSection[] = [
  { id: "dashboard", label: "Tableau de bord", capabilities: ["dashboard.view"] },
  { id: "rooms", label: "Chambres", capabilities: ["rooms.view", "rooms.stay", "rooms.headcount", "rooms.cleaning", "rooms.inventory"] },
  {
    id: "requests",
    label: "Demandes",
    capabilities: ["requests.view", "requests.create", "requests.dispatch", "requests.acknowledge", "requests.resolve", "requests.edit", "requests.delete"],
  },
  { id: "work", label: "Espaces d’équipe", capabilities: ["maintenance.work", "housekeeping.work"] },
  { id: "calendar", label: "Calendrier", capabilities: ["calendar.view", "reminders.assign", "events.manage", "marketing.view"] },
  { id: "planning", label: "Emploi du temps", capabilities: ["planning.view", "planning.edit"] },
  { id: "messages", label: "Messages", capabilities: ["messages.use", "channels.manage"] },
  { id: "staff", label: "Personnel", capabilities: ["staff.manage"] },
  { id: "analytics", label: "Analyses", capabilities: ["analytics.view", "analytics.rooms", "analytics.staff"] },
  { id: "administration", label: "Administration", capabilities: ["accounts.manage", "access.view", "audit.view", "lists.manage", "hotel.manage"] },
];

export const capabilityLabel = (capability: Capability) => CAPABILITY_INFO[capability].label;
export const isReadCapability = (capability: Capability) => CAPABILITY_INFO[capability].read === true;

/** none: nothing · view: looks only · partial: some actions · full: everything in the section.
 *  The labels are one short word each: they sit in a narrow column, one per role. */
export type AccessLevel = "none" | "view" | "partial" | "full";

export const ACCESS_LEVEL_LABEL: Record<AccessLevel, string> = {
  none: "Aucun",
  view: "Lecture",
  partial: "Partiel",
  full: "Complet",
};

/** What a role has in a section, from the same rules the app enforces. */
export function accessLevel(role: Role, section: AccessSection): AccessLevel {
  const held = section.capabilities.filter((c) => can(role, c));
  if (held.length === 0) return "none";
  if (held.length === section.capabilities.length) return "full";
  return held.every(isReadCapability) ? "view" : "partial";
}
