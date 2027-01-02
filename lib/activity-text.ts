import { delayLabel } from "./deadlines";
import { GUEST_LEVELS, isGuestLevel } from "./guest-services";
import { departmentLabel } from "./format";
import { problemCatalog, type ProblemCatalog } from "./problems";
import { ROLE_LABEL, isRole } from "./roles";
import { CLEANING_LABEL } from "./rooms";
import { TICKET_PRIORITY } from "./tickets";
import type { ActivityLine } from "./activity";

const text = (value: unknown) => (typeof value === "string" ? value : typeof value === "number" ? String(value) : "");
const roleText = (value: unknown) => (isRole(value) ? ROLE_LABEL[value] : text(value));

const STAY: Record<string, string> = { OCCUPIED: "Arrivée", VACANT_DIRTY: "Départ", RESERVED: "Réservée" };
const SHIFT: Record<string, string> = { ON_SHIFT: "Début de service", OFF_SHIFT: "Fin de service", ON_BREAK: "Pause" };
const ABSENCE: Record<string, string> = { leave: "Congé", sick: "Maladie", other: "Absence" };
const day = (value: unknown) => (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) ? `${value.slice(8)}/${value.slice(5, 7)}/${value.slice(0, 4)}` : text(value));
const WEEKDAYS = ["", "lundi", "mardi", "mercredi", "jeudi", "vendredi", "samedi", "dimanche"];
const FIELDS: Record<string, string> = {
  full_name: "nom",
  role: "fonction",
  department: "service",
  phone_number: "téléphone",
  skill_tags: "compétences",
  shift_status: "statut de service",
  is_present: "présence",
};

const NO_PROBLEMS = problemCatalog([]);

const listOf = (d: Record<string, unknown>, serviceName: (code: string) => string) =>
  d.list === "job" ? "Fonctions" : d.list === "block" ? "Blocs" : d.list === "channel" ? "Canaux" : d.list === "guest_service" ? "Services clients" : d.department ? serviceName(text(d.department)) : "";

export function activityDetail(line: Pick<ActivityLine, "action" | "details">, problems: ProblemCatalog = NO_PROBLEMS, serviceName: (code: string) => string = departmentLabel): string {
  const d = line.details ?? {};
  const parts: string[] = [];
  switch (line.action) {
    case "request.create":
    case "request.create_past":
    case "request.report":
    case "request.review":
    case "request.edit":
      if (d.department) parts.push(serviceName(text(d.department)));
      if (d.category) parts.push(problems.label({ category: text(d.category), other_problem: text(d.other_problem) || null }));
      if (d.priority && d.priority !== "STANDARD") parts.push(TICKET_PRIORITY[d.priority as keyof typeof TICKET_PRIORITY]?.label ?? text(d.priority));
      break;
    case "request.assign":
      parts.push(d.from ? `de ${text(d.from)} à ${text(d.to)}` : d.to ? `à ${text(d.to)}` : "");
      break;
    case "room.stay":
      parts.push(STAY[text(d.state)] ?? text(d.state));
      break;
    case "room.checkin":
      if (Number(d.guests) > 0) parts.push(`${d.guests} fiche(s)`);
      break;
    case "room.move":
      if (d.to) parts.push(`vers la ${text(d.to)}`);
      parts.push(d.used === true ? "utilisée" : "non utilisée");
      break;
    case "guest_service.create":
    case "guest_service.edit":
    case "guest_service.cancel":
    case "guest_service.ready":
    case "guest_service.reopen":
      parts.push(text(d.label));
      if (isGuestLevel(d.level) && d.level !== "STANDARD") parts.push(GUEST_LEVELS[d.level].label);
      break;
    case "floor_report.sign":
      if (Number(d.version) > 1) parts.push(`correction, version ${text(d.version)}`);
      break;
    case "room.types":
      parts.push(`${text(d.changed)} chambre(s)`);
      break;
    case "hotel.checkin":
      parts.push(d.open === true ? "ouvert, nouveau QR code" : "fermé");
      break;
    case "room.cleaning":
      parts.push(CLEANING_LABEL[d.status as keyof typeof CLEANING_LABEL] ?? text(d.status));
      break;
    case "room.out":
      parts.push(text(d.reason));
      break;
    case "room.headcount":
      parts.push(`${text(d.adults) || 0} adulte(s), ${text(d.children) || 0} enfant(s)`);
      break;
    case "room.create_range":
      parts.push(`${text(d.created)} chambre(s), ${text(d.first)} à ${text(d.last)}`);
      if (Number(d.skipped) > 0) parts.push(`${text(d.skipped)} déjà présente(s)`);
      break;
    case "room.layout":
      parts.push(d.sides_by_parity === true ? "impairs et pairs de chaque côté" : "une seule rangée");
      break;
    case "staff.shift":
      parts.push(SHIFT[text(d.shift)] ?? text(d.shift));
      break;
    case "staff.hours":
      if (Array.isArray(d.weekdays)) parts.push((d.weekdays as unknown[]).map((w) => WEEKDAYS[Number(w)] ?? "").filter(Boolean).join(", "));
      parts.push(d.day_off === true ? "repos" : `${text(d.start)} – ${text(d.end)}`);
      break;
    case "staff.hours_copy":
      if (Array.isArray(d.to)) parts.push(`vers ${d.to.length} employé(s)`);
      break;
    case "staff.day":
      parts.push(day(d.date));
      parts.push(d.plan === "off" ? "repos" : d.plan === "usual" ? "" : text(d.plan).replace("-", " – "));
      if (d.worked) parts.push(`fait : ${text(d.worked).replace("-", " – ")}`);
      break;
    case "staff.paint":
      parts.push(text(d.value));
      if (Number(d.days) > 0) parts.push(`${d.days} jour(s), ${d.people} personne(s)`);
      break;
    case "staff.absence":
    case "staff.absence_remove":
      parts.push(ABSENCE[text(d.kind)] ?? text(d.kind));
      parts.push(d.from === d.to ? day(d.from) : `du ${day(d.from)} au ${day(d.to)}`);
      break;
    case "staff.absent":
      if (Number(d.moved_requests) > 0) parts.push(`${d.moved_requests} requête(s) affectée(s) à un collègue`);
      if (Number(d.left_assigned) > 0) parts.push(`${d.left_assigned} requête(s) restée(s) affectée(s)`);
      break;
    case "staff.edit":
      if (Array.isArray(d.fields) && d.fields.length) parts.push((d.fields as unknown[]).map((f) => FIELDS[text(f)] ?? text(f)).join(", "));
      if (typeof d.chef === "boolean") parts.push(d.chef ? "devient chef de service" : "n’est plus chef de service");
      if (d.replaced_chef) parts.push(`remplace ${text(d.replaced_chef)}`);
      break;
    case "staff.approve":
    case "staff.refuse":
    case "staff.create":
      if (d.department) parts.push(serviceName(text(d.department)));
      if (d.chef === true) parts.push("chef de service");
      if (d.replaced_chef) parts.push(`remplace ${text(d.replaced_chef)}`);
      break;
    case "account.create":
      parts.push(roleText(d.role));
      if (d.employee_added === true) parts.push("employé ajouté");
      break;
    case "account.edit":
      parts.push(d.previous_role && d.previous_role !== d.role ? `${roleText(d.previous_role)} → ${roleText(d.role)}` : roleText(d.role));
      break;
    case "account.delete":
      parts.push(roleText(d.role));
      break;
    case "service.requests":
      parts.push(d.receives_requests === true ? "reçoit des requêtes" : "ne reçoit plus de requêtes");
      break;
    case "service.edit":
      if (d.previous_name) parts.push(`avant : ${text(d.previous_name)}`);
      break;
    case "list.access":
      parts.push(listOf(d, serviceName));
      parts.push(d.previous_access_role ? `${roleText(d.previous_access_role)} → ${roleText(d.access_role)}` : roleText(d.access_role));
      break;
    case "group.rename":
      if (d.previous_name) parts.push(`avant : ${text(d.previous_name)}`);
      break;
    case "message.delete":
      if (typeof d.files === "number" && d.files > 0) parts.push(d.files > 1 ? `${d.files} fichiers` : "1 fichier");
      break;
    case "meeting.start":
      parts.push(text(d.conversation));
      break;
    case "meeting.end":
      parts.push(text(d.conversation));
      if (typeof d.minutes === "number") parts.push(`${d.minutes} min`);
      if (typeof d.people === "number") parts.push(d.people > 1 ? `${d.people} personnes` : `${d.people} personne`);
      break;
    case "meeting.plan":
    case "meeting.plan_edit":
    case "meeting.plan_cancel":
      parts.push(text(d.title), text(d.conversation));
      if (d.occurrence) parts.push("une seule fois");
      break;
    case "report.send":
      parts.push(`du ${day(d.from)} au ${day(d.to)}`);
      break;
    case "list.service":
      parts.push(`${serviceName(text(d.previous_department))} → ${serviceName(text(d.department))}`);
      break;
    case "event.create":
    case "event.edit":
    case "event.delete":
      parts.push(text(d.title));
      parts.push(d.layer === "service" ? serviceName(text(d.department)) : d.layer === "marketing" ? "marketing" : "tout l’hôtel");
      if (d.scope === "one") parts.push("une seule occurrence");
      if (typeof d.day === "string") parts.push(`le ${d.day.slice(8)}/${d.day.slice(5, 7)}/${d.day.slice(0, 4)}`);
      break;
    case "list.create":
    case "list.move":
    case "list.archive":
    case "list.restore":
      parts.push(listOf(d, serviceName));
      break;
    case "list.rename":
      parts.push(listOf(d, serviceName));
      if (d.previous_label) parts.push(`avant : ${text(d.previous_label)}`);
      break;
    case "list.deadline":
      parts.push(d.minutes === null ? "retiré" : delayLabel(Number(d.minutes)));
      if (typeof d.previous_minutes === "number") parts.push(`avant : ${delayLabel(d.previous_minutes)}`);
      break;
    case "list.adopt":
      parts.push(listOf(d, serviceName));
      if (typeof d.moved === "number") parts.push(d.moved > 0 ? `${d.moved} requête(s) déplacée(s)` : "requêtes laissées en « Autre »");
      if (Array.isArray(d.names) && d.names.length) parts.push(`noms : ${(d.names as unknown[]).map(text).join(" ; ")}`);
      break;
  }
  return parts.filter(Boolean).join(" · ");
}
