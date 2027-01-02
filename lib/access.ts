import { ADMIN_ONLY, type Capability } from "./permissions";

const CAPABILITY_LABEL: Record<Capability, string> = {
  "dashboard.view": "Ouvrir le tableau de bord",

  "analytics.view": "Ouvrir les analyses",
  "analytics.rooms": "Voir l’onglet « Chambres »",
  "analytics.staff": "Voir les effectifs par service",

  "rooms.view": "Voir les chambres",
  "rooms.stay": "Enregistrer une arrivée, un délogement ou un départ",
  "rooms.headcount": "Modifier le nombre d’occupants",
  "rooms.cleaning": "Changer l’état de ménage",
  "rooms.service": "Mettre une chambre hors service, puis la remettre en service",
  "rooms.inventory": "Ajouter, renuméroter ou supprimer une chambre ; les blocs ; régler le plan",

  "guests.checkin": "Voir les fiches des clients (identité, pièce, signature) et enregistrer leur arrivée",

  "services.view": "Voir les services demandés par les clients, et les photos du résultat",
  "services.create": "Demander un service pour un client, le modifier ou l’annuler",
  "services.prepare": "Préparer les services clients et envoyer la photo du résultat",

  "floor_reports.view": "Lire et imprimer les rapports étages signés, et voir les objets trouvés",
  "floor_reports.write": "Remplir et signer le rapport étages, et enregistrer les objets trouvés",
  "lost_items.return": "Remettre un objet trouvé à son propriétaire",

  "requests.view": "Voir les réclamations, les interventions et les demandes",
  "requests.create": "Créer une requête",
  "requests.dispatch": "Créer une requête depuis n’importe quelle page",
  "requests.report": "Envoyer une intervention à la maintenance (depuis la gouvernance)",
  "requests.acknowledge": "Prendre une requête en charge",
  "requests.resolve": "Marquer une requête résolue",
  "requests.edit": "Modifier une requête",
  "requests.delete": "Supprimer une requête",

  "reviews.report": "Créer une réclamation depuis un avis client, et suivre ces réclamations",

  "maintenance.work": "Prendre en charge et résoudre les interventions du service technique",
  "housekeeping.work": "Prendre en charge et résoudre les demandes de la gouvernance",
  "service.work": "Prendre en charge et résoudre les réclamations de son service, s’il en reçoit (restauration, sécurité…)",

  "calendar.view": "Son agenda : réunions et rappels, les siens ou laissés par un collègue",
  "reminders.assign": "Laisser un rappel dans l’agenda d’un collègue",
  "events.manage": "Créer et modifier tous les événements (un chef de service : créer pour le sien, modifier les siens)",
  "marketing.view": "Voir les événements marketing et le calendrier éditorial",

  "planning.view": "Voir l’emploi du temps de tous les services (un chef de service : le sien)",
  "planning.edit": "Planifier tous les services : horaires et absences (un chef de service : le sien)",

  "messages.use": "Écrire à ses collègues et dans ses groupes",
  "groups.manage": "Créer les groupes et choisir leurs membres, pour tous les services (un chef de service : ceux du sien)",
  "messages.history": "Voir ce que disait un message modifié ou supprimé, dans les discussions qu’on peut lire",

  "staff.manage": "Gérer l’annuaire, les horaires et les absences",

  "accounts.manage": "Gérer les comptes",
  "access.view": "Voir les droits d’accès",
  "access.manage": "Modifier les droits d’accès (l’administrateur seul)",
  "audit.view": "Voir le journal d’activité",
  "lists.manage": "Configurer les services, les fonctions (et l’accès que chacune donne), les problèmes, les services clients et les canaux",
  "hotel.manage": "Modifier la fiche de l’hôtel (nom, description, lieu, logo)",
};

export interface AccessSection {
  id: string;
  label: string;
  capabilities: readonly Capability[];
}

export const SECTIONS: readonly AccessSection[] = [
  { id: "dashboard", label: "Tableau de bord", capabilities: ["dashboard.view"] },
  { id: "rooms", label: "Chambres", capabilities: ["rooms.view", "rooms.stay", "rooms.headcount", "rooms.cleaning", "rooms.service", "rooms.inventory", "guests.checkin"] },
  {
    id: "requests",
    label: "Requêtes",
    capabilities: ["requests.view", "requests.create", "requests.dispatch", "requests.report", "requests.acknowledge", "requests.resolve", "requests.edit", "requests.delete", "reviews.report"],
  },
  { id: "guest-services", label: "Services clients", capabilities: ["services.view", "services.create", "services.prepare"] },
  { id: "floor-reports", label: "Rapport étages et objets trouvés", capabilities: ["floor_reports.view", "floor_reports.write", "lost_items.return"] },
  { id: "work", label: "Espaces d’équipe", capabilities: ["maintenance.work", "housekeeping.work", "service.work"] },
  { id: "calendar", label: "Calendrier", capabilities: ["calendar.view", "reminders.assign", "events.manage", "marketing.view"] },
  { id: "planning", label: "Emploi du temps", capabilities: ["planning.view", "planning.edit"] },
  { id: "messages", label: "Messages", capabilities: ["messages.use", "groups.manage", "messages.history"] },
  { id: "staff", label: "Personnel", capabilities: ["staff.manage"] },
  { id: "analytics", label: "Analyses", capabilities: ["analytics.view", "analytics.rooms", "analytics.staff"] },
  { id: "administration", label: "Administration", capabilities: ["accounts.manage", "access.view", "access.manage", "audit.view", "lists.manage", "hotel.manage"] },
];

export const capabilityLabel = (capability: Capability) => CAPABILITY_LABEL[capability];

export const REQUIRES: Partial<Record<Capability, readonly Capability[]>> = {
  "dashboard.view": ["rooms.view", "requests.view"],
  "analytics.view": ["requests.view"],
  "analytics.rooms": ["analytics.view", "rooms.view"],
  "analytics.staff": ["analytics.view"],
  "rooms.stay": ["rooms.view"],
  "rooms.headcount": ["rooms.view"],
  "rooms.inventory": ["rooms.view", "lists.manage"],
  "guests.checkin": ["rooms.stay"],
  "services.create": ["services.view", "rooms.view"],
  "services.prepare": ["services.view"],
  "floor_reports.write": ["floor_reports.view"],
  "lost_items.return": ["floor_reports.view"],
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

export const isEditableCapability = (capability: Capability) => !ADMIN_ONLY.includes(capability);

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

export function withoutRight(rights: readonly Capability[], capability: Capability): Capability[] {
  const out = new Set(rights);
  const remove = (c: Capability) => {
    if (!out.delete(c)) return;
    for (const [dependent, needs] of Object.entries(REQUIRES) as [Capability, readonly Capability[]][]) if (needs.includes(c)) remove(dependent);
  };
  remove(capability);
  return ORDER.filter((c) => out.has(c));
}

const ORDER: readonly Capability[] = SECTIONS.flatMap((s) => s.capabilities);
