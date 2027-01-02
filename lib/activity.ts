export const ACTIVITY_PHRASE = {
  "request.create": "a créé la requête %s",
  "request.create_past": "a enregistré un incident passé, la requête %s",
  "request.acknowledge": "a pris en charge la requête %s",
  "request.assign": "a affecté la requête %s",
  "request.resolve": "a résolu la requête %s",
  "request.edit": "a modifié la requête %s",
  "request.delete": "a supprimé la requête %s",
  "request.undo": "a annulé un changement de statut de la requête %s",
  "request.reopen": "a rouvert la requête %s",
  "request.review": "a créé depuis un avis client la requête %s",
  "request.report": "a envoyé à la maintenance la requête %s",

  "room.stay": "a enregistré une arrivée ou un départ, chambre %s",
  "room.checkin": "a enregistré l’arrivée de clients avec leur fiche, chambre %s",
  "room.move": "a délogé les clients de la chambre %s",
  "room.cleaning": "a changé l’état de ménage de la chambre %s",
  "room.out": "a mis hors service la chambre %s",
  "room.back": "a remis en service la chambre %s",
  "room.headcount": "a modifié le nombre d’occupants de la chambre %s",
  "room.create": "a ajouté la chambre %s",
  "room.edit": "a modifié la chambre %s",
  "room.delete": "a supprimé la chambre %s",
  "room.create_range": "a ajouté des chambres",
  "room.layout": "a changé le plan des chambres",
  "room.types": "a changé le type de chambres",

  "guest_service.create": "a demandé un service client, chambre %s",
  "guest_service.edit": "a modifié un service client, chambre %s",
  "guest_service.cancel": "a annulé un service client, chambre %s",
  "guest_service.ready": "a terminé un service client, chambre %s",
  "guest_service.reopen": "a remis à préparer un service client, chambre %s",

  "floor_report.sign": "a signé le rapport étages du %s",
  "lost_item.create": "a enregistré un objet trouvé : %s",
  "lost_item.edit": "a modifié un objet trouvé : %s",
  "lost_item.delete": "a supprimé un objet trouvé : %s",
  "lost_item.return": "a remis un objet trouvé : %s",
  "lost_item.keep": "a repris un objet trouvé : %s",

  "staff.create": "a ajouté %s au personnel",
  "staff.approve": "a validé le compte de %s",
  "staff.refuse": "a refusé le compte de %s",
  "staff.edit": "a modifié la fiche de %s",
  "staff.delete": "a retiré %s du personnel",
  "staff.anonymize": "a anonymisé une fiche du personnel",
  "staff.shift": "a changé le statut de service de %s",
  "staff.absent": "a déclaré absent(e) %s",
  "staff.absent_undo": "a annulé l’absence de %s",
  "staff.hours": "a modifié les horaires habituels de %s",
  "staff.hours_copy": "a copié la semaine de %s",
  "staff.day": "a modifié une journée de %s",
  "staff.paint": "a rempli plusieurs jours de l’emploi du temps",
  "staff.absence": "a déclaré une absence de %s",
  "staff.absence_remove": "a supprimé une absence de %s",

  "service.create": "a créé le service %s",
  "service.edit": "a modifié le service %s",
  "service.delete": "a supprimé le service %s",
  "service.requests": "a changé la réception des requêtes, service %s",
  "service.archive": "a archivé le service %s",
  "service.restore": "a rétabli le service %s",

  "account.create": "a créé le compte de %s",
  "account.edit": "a modifié le compte de %s",
  "account.reset_password": "a réinitialisé le mot de passe de %s",
  "account.disable": "a désactivé le compte de %s",
  "account.enable": "a réactivé le compte de %s",
  "account.delete": "a supprimé le compte de %s",
  "account.password_change": "a changé son mot de passe",

  "list.create": "a ajouté « %s » à une liste",
  "list.rename": "a renommé « %s »",
  "list.move": "a déplacé « %s » dans sa liste",
  "list.archive": "a archivé « %s »",
  "list.restore": "a rétabli « %s »",
  "list.adopt": "a ajouté à la liste « %s », signalé sous « Autre »",
  "list.access": "a changé l’accès donné par « %s »",
  "list.service": "a changé de service « %s »",
  "list.deadline": "a changé le délai « %s »",

  "access.change": "a modifié les droits : %s",

  "event.create": "a ajouté un événement",
  "event.edit": "a modifié un événement",
  "event.delete": "a supprimé un événement",

  "message.edit": "a modifié un message, %s",
  "message.delete": "a supprimé un message, %s",

  "group.rename": "a renommé le groupe %s",

  "meeting.start": "a démarré une réunion",
  "meeting.end": "a terminé une réunion",
  "meeting.plan": "a planifié une réunion",
  "meeting.plan_edit": "a modifié une réunion planifiée",
  "meeting.plan_cancel": "a annulé une réunion planifiée",

  "report.send": "a envoyé le rapport d’analyse à %s",

  "hotel.edit": "a modifié la fiche de l’hôtel",
  "hotel.checkin": "a changé le formulaire d’arrivée des clients",
  "hotel.logo": "a changé le logo de l’hôtel",
} as const;

export type ActivityAction = keyof typeof ACTIVITY_PHRASE;

export type ActivityEntity = "request" | "room" | "guest_service" | "floor_report" | "lost_item" | "staff" | "service" | "account" | "list" | "event" | "hotel" | "access" | "message" | "group" | "meeting" | "report";

export const ACTIVITY_ENTITY_LABEL: Record<ActivityEntity, string> = {
  request: "Requêtes",
  room: "Chambres",
  guest_service: "Services clients",
  floor_report: "Rapports étages",
  lost_item: "Objets trouvés",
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
  report: "Rapports",
};

export const activityEntity = (action: string) => action.slice(0, action.indexOf(".")) as ActivityEntity;

export function activityPhrase(action: string, subject: string): string {
  const phrase = (ACTIVITY_PHRASE as Record<string, string>)[action];
  if (!phrase) return action;
  return (/^[aeiouyàâéèêëîïôûh]/i.test(subject) ? phrase.replace("de %s", "d’%s") : phrase).replace("%s", () => subject);
}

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
