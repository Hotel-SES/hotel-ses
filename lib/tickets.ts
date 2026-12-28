import type { HotelRoom, Reclamation } from "@/utils/roomsData";
import { departmentLabel } from "@/lib/format";
import { formatDate, formatTime, hotelDayNumber } from "@/lib/datetime";
import type { Tone } from "@/lib/rooms";

export function isOpenTicket(ticket: Pick<Reclamation, "status">): boolean {
  return ticket.status !== "RESOLVED";
}

export function countOpenTickets(tickets: readonly Pick<Reclamation, "status">[]): number {
  return tickets.filter(isOpenTicket).length;
}

export function countRoomsNeedingAttention(
  rooms: readonly Pick<HotelRoom, "id" | "cleaning_status" | "out_of_service_at">[],
  tickets: readonly Pick<Reclamation, "room_id" | "status">[]
): number {
  const withOpenTicket = new Set(tickets.filter(isOpenTicket).map((t) => t.room_id));
  return rooms.filter((r) => r.cleaning_status === "DIRTY" || Boolean(r.out_of_service_at) || withOpenTicket.has(r.id)).length;
}

type Located = Pick<Reclamation, "source"> & { room?: { room_number?: string | null } | null };
export const roomNumberOf = (t: Located) => t.room?.room_number ?? (t.source === "review" ? "Avis" : "?");
export const roomNameOf = (t: Located) => (t.room?.room_number ? `Chambre ${t.room.room_number}` : t.source === "review" ? "Avis client" : "Chambre ?");

export type DeadlineState = { kind: "ok" | "soon"; minutesLeft: number } | { kind: "late"; minutesLate: number };

export function deadlineState(ticket: Pick<Reclamation, "status" | "sla_deadline" | "created_at" | "reopened_at">, at: number): DeadlineState | null {
  if (!isOpenTicket(ticket) || !ticket.sla_deadline) return null;
  const deadline = Date.parse(ticket.sla_deadline);
  const late = minutesLate(ticket, at);
  if (late != null) return { kind: "late", minutesLate: late };
  const minutesLeft = Math.max(0, Math.ceil((deadline - at) / 60_000));
  const start = Date.parse(ticket.reopened_at ?? ticket.created_at ?? "");
  const window = Number.isNaN(start) ? 0 : (deadline - start) / 60_000;
  return { kind: minutesLeft <= Math.max(5, window / 4) ? "soon" : "ok", minutesLeft };
}

export function minutesLate(ticket: Pick<Reclamation, "status" | "sla_deadline">, at: number): number | null {
  if (!isOpenTicket(ticket) || !ticket.sla_deadline) return null;
  const late = Math.floor((at - Date.parse(ticket.sla_deadline)) / 60_000);
  return late >= 1 ? late : null;
}

export function deadlineBy(deadline: string, at: number): string {
  const time = formatTime(deadline);
  return hotelDayNumber(deadline) === hotelDayNumber(at) ? `avant ${time}` : `avant le ${formatDate(deadline)} à ${time}`;
}

export function lateFor(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h`;
  return `${Math.floor(minutes / (24 * 60))} j`;
}

export function isUrgentOpenTicket(ticket: Pick<Reclamation, "status" | "priority">): boolean {
  return isOpenTicket(ticket) && (ticket.priority === "EMERGENCY" || ticket.priority === "HIGH");
}

export const byUrgency = (a: Reclamation, b: Reclamation) =>
  (TICKET_PRIORITY[a.priority]?.order ?? 9) - (TICKET_PRIORITY[b.priority]?.order ?? 9) || (a.created_at ?? "").localeCompare(b.created_at ?? "");

export type DateRange = "ALL" | "TODAY" | "WEEK" | "MONTH" | "ARCHIVE";

export const DATE_RANGES = [
  { value: "ALL", label: "Toute la période" },
  { value: "TODAY", label: "Aujourd’hui" },
  { value: "WEEK", label: "7 jours" },
  { value: "MONTH", label: "30 jours" },
  { value: "ARCHIVE", label: "Plus ancien" },
] as const satisfies readonly { value: DateRange; label: string }[];

export const TICKET_STATUS: Record<Reclamation["status"], { label: string; tone: Tone; order: number }> = {
  OPEN: { label: "Ouverte", tone: "danger", order: 0 },
  ACKNOWLEDGED: { label: "Prise en charge", tone: "warning", order: 1 },
  IN_PROGRESS: { label: "En cours", tone: "warning", order: 2 },
  RESOLVED: { label: "Résolue", tone: "success", order: 3 },
};

export const TICKET_PRIORITY: Record<Reclamation["priority"], { label: string; tone: Tone; order: number }> = {
  EMERGENCY: { label: "Urgente", tone: "danger", order: 0 },
  HIGH: { label: "Haute", tone: "warning", order: 1 },
  STANDARD: { label: "Normale", tone: "neutral", order: 2 },
};

export type TicketStatusFilter = "ALL" | Reclamation["status"];

export const TICKET_STATUS_OPTIONS: { value: TicketStatusFilter; label: string }[] = [
  { value: "ALL", label: "Tous les statuts" },
  ...(Object.keys(TICKET_STATUS) as Reclamation["status"][]).map((s) => ({ value: s, label: TICKET_STATUS[s].label })),
];


export function matchesTicketQuery(
  ticket: Pick<Reclamation, "category" | "description"> & Partial<Pick<Reclamation, "department">> & { room?: { room_number?: string | null } | null; assigned_to?: { full_name?: string | null } | null },
  query: string,
  problem: string,
  serviceName: (code: string) => string = departmentLabel
): boolean {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [
    ticket.room?.room_number,
    ticket.category,
    problem,
    ticket.department ? serviceName(ticket.department) : undefined,
    ticket.description,
    ticket.assigned_to?.full_name,
  ].some((v) => v?.toLowerCase().includes(q));
}

export function inDateRange(ticket: Pick<Reclamation, "created_at">, range: DateRange, now: number): boolean {
  if (range === "ALL" || !ticket.created_at) return true;
  const created = new Date(ticket.created_at);
  if (Number.isNaN(created.getTime())) return true;
  const days = hotelDayNumber(now) - hotelDayNumber(created);
  if (range === "TODAY") return days <= 0;
  if (range === "WEEK") return days < 7;
  if (range === "MONTH") return days < 30;
  return days >= 30;
}

export function resolutionMs(ticket: Pick<Reclamation, "status" | "created_at" | "resolved_at">): number | null {
  if (ticket.status !== "RESOLVED" || !ticket.created_at || !ticket.resolved_at) return null;
  const ms = new Date(ticket.resolved_at).getTime() - new Date(ticket.created_at).getTime();
  return Number.isFinite(ms) && ms >= 0 ? ms : null;
}

export const REOPEN_DAYS = 7;

export function reopenable(ticket: Pick<Reclamation, "status" | "resolved_at">, at: number = Date.now()): boolean {
  if (ticket.status !== "RESOLVED" || !ticket.resolved_at) return false;
  return at - Date.parse(ticket.resolved_at) < REOPEN_DAYS * 24 * 3_600_000;
}

export const RESOLUTION_NOTE_MAX = 500;

export const NOTE_NEEDED = `Dites ce qui a été fait, en ${RESOLUTION_NOTE_MAX} caractères au plus.`;

export function cleanResolutionNote(note: unknown): string | null {
  const text = typeof note === "string" ? note.trim() : "";
  return text && text.length <= RESOLUTION_NOTE_MAX ? text : null;
}

export const HISTORY_PAGE = 30;

export const doneBy = (ticket: Pick<Reclamation, "assigned_to" | "resolved_by">) => ticket.assigned_to?.full_name ?? ticket.resolved_by?.full_name;

export type RequestStatusFields = Pick<Reclamation, "id" | "status" | "acknowledged_by_staff_id" | "assigned_staff_id" | "resolved_by_staff_id"> & {
  acknowledged_at: string | null;
  resolved_at: string | null;
};

export const REQUEST_STATUS_COLUMNS = "id, status, acknowledged_at, acknowledged_by_staff_id, assigned_staff_id, resolved_at, resolved_by_staff_id";

export type RequestSeen = {
  department: string;
  category: string;
  other_problem: string | null;
  priority: Reclamation["priority"];
  description: string;
  assigned_staff_id: number | null;
};

export const requestSeen = (t: Reclamation): RequestSeen => ({
  department: t.department,
  category: t.category,
  other_problem: t.other_problem ?? null,
  priority: t.priority,
  description: t.description,
  assigned_staff_id: t.assigned_staff_id ?? null,
});

export function isRequestSeen(v: unknown): v is RequestSeen {
  if (typeof v !== "object" || v === null) return false;
  const s = v as Record<string, unknown>;
  const text = (x: unknown) => typeof x === "string";
  return (
    text(s.department) &&
    text(s.category) &&
    (s.other_problem === null || text(s.other_problem)) &&
    text(s.priority) &&
    text(s.description) &&
    (s.assigned_staff_id === null || Number.isSafeInteger(s.assigned_staff_id)) &&
    Object.keys(s).length === 6
  );
}

export const UNDO_WINDOW_MS = 10 * 60_000;

export const BULK_MAX = 100;
export const ROOMS_BULK_MAX = 500;

export function undoRefusal(before: RequestStatusFields, now: RequestStatusFields, me: number, at: number = Date.now()): string | null {
  if (before.id !== now.id) return "Requête introuvable.";
  if (before.status === "RESOLVED" || !(before.status in TICKET_STATUS)) return "État d’origine non valide.";
  const recent = (iso: string | null) => iso !== null && at - Date.parse(iso) <= UNDO_WINDOW_MS && Date.parse(iso) <= at;
  const mine =
    (now.status === "RESOLVED" && now.resolved_by_staff_id === me && recent(now.resolved_at)) ||
    (now.status === "IN_PROGRESS" && now.acknowledged_by_staff_id === me && recent(now.acknowledged_at));
  if (!mine) return "Ce changement ne peut plus être annulé.";
  const past = (iso: string | null) => iso === null || Date.parse(iso) <= at;
  if (!past(before.acknowledged_at) || !past(before.resolved_at)) return "État d’origine non valide.";
  return null;
}
