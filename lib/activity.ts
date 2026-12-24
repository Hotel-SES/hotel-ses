/**
 * The activity log's vocabulary: every action the app records (table activity_log),
 * with the words shown to people on the « Journal d’activité » page.
 * Plain module: used by the server actions and by the page.
 */

export const ACTIVITY_LABEL = {
  "request.create": "Requête créée",
  "request.create_past": "Incident passé enregistré",
  "request.acknowledge": "Requête prise en charge",
  "request.resolve": "Requête résolue",
  "request.edit": "Requête modifiée",
  "request.delete": "Requête supprimée",
  "request.undo": "Changement de statut annulé",
  "request.reopen": "Requête rouverte",
  "request.report": "Intervention envoyée par la gouvernance",

  "room.stay": "Arrivée ou départ enregistré",
  "room.cleaning": "État de ménage changé",
  "room.headcount": "Nombre d’occupants modifié",
  "room.create": "Chambre ajoutée",
  "room.edit": "Chambre modifiée",
  "room.delete": "Chambre supprimée",
  "room.create_range": "Chambres ajoutées",
  "room.layout": "Plan des chambres changé",

  "staff.create": "Employé ajouté",
  "staff.edit": "Employé modifié",
  "staff.delete": "Employé supprimé",
  "staff.anonymize": "Fiche employé anonymisée",
  "staff.shift": "Service commencé ou terminé",
  "staff.absent": "Employé marqué absent",
  "staff.absent_undo": "Absence annulée",
  "staff.hours": "Horaires habituels modifiés",
  "staff.hours_copy": "Semaine type copiée",
  "staff.day": "Journée modifiée",
  "staff.paint": "Planning rempli",
  "staff.absence": "Absence déclarée",
  "staff.absence_remove": "Absence supprimée",

  "service.create": "Service créé",
  "service.edit": "Service modifié",
  "service.delete": "Service supprimé",
  "service.requests": "Réception des requêtes changée",
  "service.archive": "Service archivé",
  "service.restore": "Service rétabli",

  "account.create": "Compte créé",
  "account.edit": "Compte modifié",
  "account.reset_password": "Mot de passe réinitialisé",
  "account.disable": "Compte désactivé",
  "account.enable": "Compte réactivé",
  "account.delete": "Compte supprimé",
  "account.password_change": "Mot de passe changé",

  "list.create": "Élément de liste ajouté",
  "list.rename": "Élément de liste renommé",
  "list.move": "Liste réordonnée",
  "list.archive": "Élément de liste archivé",
  "list.restore": "Élément de liste rétabli",
  "list.adopt": "« Autre » ajouté à la liste",
  "list.access": "Accès d’une fonction changé",
  "list.service": "Fonction changée de service",

  "access.change": "Droits d’un accès modifiés",

  "event.create": "Événement ajouté",
  "event.edit": "Événement modifié",
  "event.delete": "Événement supprimé",

  "message.edit": "Message modifié",
  "message.delete": "Message supprimé",

  "group.rename": "Groupe renommé",

  "meeting.start": "Réunion démarrée",
  "meeting.end": "Réunion terminée",
  "meeting.plan": "Réunion planifiée",
  "meeting.plan_edit": "Réunion planifiée modifiée",
  "meeting.plan_cancel": "Réunion planifiée annulée",

  "hotel.edit": "Fiche de l’hôtel modifiée",
  "hotel.logo": "Logo de l’hôtel changé",
} as const;

export type ActivityAction = keyof typeof ACTIVITY_LABEL;

/** What an action is about: the part before the dot. */
export type ActivityEntity = "request" | "room" | "staff" | "service" | "account" | "list" | "event" | "hotel" | "access" | "message" | "group" | "meeting";

export const ACTIVITY_ENTITY_LABEL: Record<ActivityEntity, string> = {
  request: "Requêtes",
  room: "Chambres",
  staff: "Personnel",
  service: "Services",
  account: "Comptes",
  list: "Listes",
  event: "Calendrier",
  hotel: "Hôtel",
  access: "Droits d’accès",
  message: "Messages",
  group: "Groupes",
  meeting: "Réunions",
};

export const activityEntity = (action: ActivityAction) => action.slice(0, action.indexOf(".")) as ActivityEntity;

/** Label of a stored action; an action this version does not know is shown as stored. */
export const activityLabel = (action: string) => (ACTIVITY_LABEL as Record<string, string>)[action] ?? action;

/** One line of the log, as the page reads it. */
export interface ActivityLine {
  id: number;
  occurred_at: string;
  actor_staff_id: number | null;
  actor_name: string;
  on_behalf_of_staff_id: number | null;
  on_behalf_of_name: string | null;
  action: string;
  entity: string;
  entity_id: string | null;
  details: Record<string, unknown>;
}
