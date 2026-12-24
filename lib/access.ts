import { ADMIN_ONLY, can, type Capability, type Rights } from "./permissions";

/**
 * The capabilities of lib/permissions.ts, described for people: each with a label,
 * grouped by section of the app; the level a role has in a section; and the rights
 * that need another one (REQUIRES), so the admin cannot give a role a button whose
 * page it cannot open. Read by « Droits d’accès » (components/features/AccessMatrix.tsx).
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

  "requests.view": { label: "Voir les requêtes (réclamations, interventions, demandes)", read: true },
  "requests.create": { label: "Créer une requête" },
  "requests.dispatch": { label: "Créer une requête depuis n’importe quelle page" },
  "requests.report": { label: "Envoyer une intervention à la maintenance (depuis la gouvernance)" },
  "requests.acknowledge": { label: "Prendre une requête en charge" },
  "requests.resolve": { label: "Marquer une requête résolue" },
  "requests.edit": { label: "Modifier une requête" },
  "requests.delete": { label: "Supprimer une requête" },

  "maintenance.work": { label: "Prendre en charge et résoudre les interventions du service technique" },
  "housekeeping.work": { label: "Prendre en charge et résoudre les demandes de la gouvernance" },
  "service.work": { label: "Prendre en charge et résoudre les réclamations de son service, s’il en reçoit (restauration, sécurité…)" },

  "calendar.view": { label: "Son agenda : réunions et rappels, les siens ou laissés par un collègue" },
  "reminders.assign": { label: "Laisser un rappel dans l’agenda d’un collègue" },
  "events.manage": { label: "Créer et modifier tous les événements (un chef de service : créer pour le sien, modifier les siens)" },
  "marketing.view": { label: "Voir les événements marketing et le calendrier éditorial", read: true },

  "planning.view": { label: "Voir l’emploi du temps de tous les services (un chef de service : le sien)", read: true },
  "planning.edit": { label: "Planifier tous les services : horaires et absences (un chef de service : le sien)" },

  "messages.use": { label: "Écrire à ses collègues et dans ses groupes" },
  "groups.manage": { label: "Créer les groupes et choisir leurs membres, pour tous les services (un chef de service : ceux du sien)" },
  "messages.history": { label: "Voir ce que disait un message modifié ou supprimé, dans les discussions qu’on peut lire", read: true },

  "staff.manage": { label: "Gérer l’annuaire, les horaires et les absences" },

  "accounts.manage": { label: "Gérer les comptes" },
  "access.view": { label: "Voir les droits d’accès", read: true },
  "access.manage": { label: "Modifier les droits d’accès (l’administrateur seul)" },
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
    label: "Requêtes",
    capabilities: ["requests.view", "requests.create", "requests.dispatch", "requests.report", "requests.acknowledge", "requests.resolve", "requests.edit", "requests.delete"],
  },
  { id: "work", label: "Espaces d’équipe", capabilities: ["maintenance.work", "housekeeping.work", "service.work"] },
  { id: "calendar", label: "Calendrier", capabilities: ["calendar.view", "reminders.assign", "events.manage", "marketing.view"] },
  { id: "planning", label: "Emploi du temps", capabilities: ["planning.view", "planning.edit"] },
  { id: "messages", label: "Messages", capabilities: ["messages.use", "groups.manage", "messages.history"] },
  { id: "staff", label: "Personnel", capabilities: ["staff.manage"] },
  { id: "analytics", label: "Analyses", capabilities: ["analytics.view", "analytics.rooms", "analytics.staff"] },
  { id: "administration", label: "Administration", capabilities: ["accounts.manage", "access.view", "access.manage", "audit.view", "lists.manage", "hotel.manage"] },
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

/** What these rights give in a section. */
export function accessLevel(rights: Rights, section: AccessSection): AccessLevel {
  const held = section.capabilities.filter((c) => can(rights, c));
  if (held.length === 0) return "none";
  if (held.length === section.capabilities.length) return "full";
  return held.every(isReadCapability) ? "view" : "partial";
}

/**
 * Rights that need others: what the page or the data behind a capability needs. Ticking
 * a right on « Droits d’accès » ticks what it needs; unticking one unticks what needs it
 * (withRight, withoutRight). Every role's defaults already respect it (lib/access.test.ts).
 */
export const REQUIRES: Partial<Record<Capability, readonly Capability[]>> = {
  "dashboard.view": ["rooms.view", "requests.view"],
  "analytics.view": ["requests.view"],
  "analytics.rooms": ["analytics.view", "rooms.view"],
  "analytics.staff": ["analytics.view"],
  "rooms.stay": ["rooms.view"],
  "rooms.headcount": ["rooms.view"],
  // the rooms and blocks are tabs of « Configuration »
  "rooms.inventory": ["rooms.view", "lists.manage"],
  "requests.create": ["requests.view"],
  "requests.dispatch": ["requests.create"],
  "requests.acknowledge": ["requests.view"],
  "requests.resolve": ["requests.view"],
  "requests.edit": ["requests.view"],
  "requests.delete": ["requests.view"],
  "reminders.assign": ["calendar.view"],
  "events.manage": ["calendar.view"],
  "marketing.view": ["calendar.view"],
  "planning.edit": ["planning.view"],
  "groups.manage": ["messages.use"],
  "messages.history": ["messages.use"],
};

/** Whether the admin may give or take this right from a role (access.manage stays the admin's). */
export const isEditableCapability = (capability: Capability) => !ADMIN_ONLY.includes(capability);

/** The rights with one added, and everything it needs, recursively. */
export function withRight(rights: readonly Capability[], capability: Capability): Capability[] {
  const out = new Set(rights);
  const seen = new Set<Capability>();
  const add = (c: Capability) => {
    if (seen.has(c)) return;
    seen.add(c);
    out.add(c);
    for (const need of REQUIRES[c] ?? []) add(need);
  };
  add(capability);
  return ORDER.filter((c) => out.has(c));
}

/** The rights with one removed, and everything that needs it, recursively. */
export function withoutRight(rights: readonly Capability[], capability: Capability): Capability[] {
  const out = new Set(rights);
  const remove = (c: Capability) => {
    if (!out.delete(c)) return;
    for (const [dependent, needs] of Object.entries(REQUIRES) as [Capability, readonly Capability[]][]) if (needs.includes(c)) remove(dependent);
  };
  remove(capability);
  return ORDER.filter((c) => out.has(c));
}

/** The capabilities in the order of the page (section by section). */
const ORDER: readonly Capability[] = SECTIONS.flatMap((s) => s.capabilities);
