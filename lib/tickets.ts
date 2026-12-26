import type { HotelRoom, Reclamation } from "@/utils/roomsData";
import { departmentLabel } from "@/lib/format";
import { formatDate, formatTime, hotelDayNumber } from "@/lib/datetime";
import type { Tone } from "@/lib/rooms";

/** A ticket is open until it is resolved (OPEN, ACKNOWLEDGED or IN_PROGRESS). */
export function isOpenTicket(ticket: Pick<Reclamation, "status">): boolean {
  return ticket.status !== "RESOLVED";
}

export function countOpenTickets(tickets: readonly Pick<Reclamation, "status">[]): number {
  return tickets.filter(isOpenTicket).length;
}

/** Rooms that need someone: dirty, out of service, or with at least one open ticket. */
export function countRoomsNeedingAttention(
  rooms: readonly Pick<HotelRoom, "id" | "cleaning_status" | "out_of_service_at">[],
  tickets: readonly Pick<Reclamation, "room_id" | "status">[]
): number {
  const withOpenTicket = new Set(tickets.filter(isOpenTicket).map((t) => t.room_id));
  return rooms.filter((r) => r.cleaning_status === "DIRTY" || Boolean(r.out_of_service_at) || withOpenTicket.has(r.id)).length;
}

type Located = Pick<Reclamation, "source"> & { room?: { room_number?: string | null } | null };
/** What stands for the room, in large: its number, or « Avis » for a guest review that does not say. */
export const roomNumberOf = (t: Located) => t.room?.room_number ?? (t.source === "review" ? "Avis" : "?");
/** The same in a sentence: « Chambre 1204 », « Avis client ». */
export const roomNameOf = (t: Located) => (t.room?.room_number ? `Chambre ${t.room.room_number}` : t.source === "review" ? "Avis client" : "Chambre ?");

export type DeadlineState = { kind: "ok" | "soon"; minutesLeft: number } | { kind: "late"; minutesLate: number };

/**
 * Where an open request stands against its deadline (set by the database, from the
 * hotel's times: lib/deadlines.ts): time left, « soon » in the last quarter of its window (at least the last
 * 5 minutes), or late. The window starts at the last reopen, else the creation.
 */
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

/** Minutes past its deadline for an open request, null when it is not late. */
export function minutesLate(ticket: Pick<Reclamation, "status" | "sla_deadline">, at: number): number | null {
  if (!isOpenTicket(ticket) || !ticket.sla_deadline) return null;
  const late = Math.floor((at - Date.parse(ticket.sla_deadline)) / 60_000);
  return late >= 1 ? late : null;
}

/** « avant 14:30 » today, « avant le 12/12/2026 à 09:00 » another day (hotel time). */
export function deadlineBy(deadline: string, at: number): string {
  const time = formatTime(deadline);
  return hotelDayNumber(deadline) === hotelDayNumber(at) ? `avant ${time}` : `avant le ${formatDate(deadline)} à ${time}`;
}

/** "25 min", "2 h", "3 j": a duration, rounded down (how late, how long left). */
export function lateFor(minutes: number): string {
  if (minutes < 60) return `${minutes} min`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} h`;
  return `${Math.floor(minutes / (24 * 60))} j`;
}

/** Open and emergency or high priority. */
export function isUrgentOpenTicket(ticket: Pick<Reclamation, "status" | "priority">): boolean {
  return isOpenTicket(ticket) && (ticket.priority === "EMERGENCY" || ticket.priority === "HIGH");
}

/** What to do first: the highest priority, then the oldest. */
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

/** Ticket status: label, badge tone and sort order (open first). The one definition. */
export const TICKET_STATUS: Record<Reclamation["status"], { label: string; tone: Tone; order: number }> = {
  OPEN: { label: "Ouverte", tone: "danger", order: 0 },
  ACKNOWLEDGED: { label: "Prise en charge", tone: "warning", order: 1 },
  IN_PROGRESS: { label: "En cours", tone: "warning", order: 2 },
  RESOLVED: { label: "Résolue", tone: "success", order: 3 },
};

/** Ticket priority: label, tone and sort order (most urgent first). */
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


/** Free-text ticket search: room number, problem (code and label: `problem`), department label, description and assignee. */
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

/** Date-range filter for ticket lists. Tickets without a creation date always match. */
export function inDateRange(ticket: Pick<Reclamation, "created_at">, range: DateRange, now: number): boolean {
  if (range === "ALL" || !ticket.created_at) return true;
  const created = new Date(ticket.created_at);
  if (Number.isNaN(created.getTime())) return true; // unparseable dates always match
  // hotel calendar days: "Today" is the hotel's today, not the last 24 hours
  const days = hotelDayNumber(now) - hotelDayNumber(created);
  if (range === "TODAY") return days <= 0;
  if (range === "WEEK") return days < 7;
  if (range === "MONTH") return days < 30;
  return days >= 30;
}

/** Time from creation to resolution, in ms; null when unknown or inconsistent. */
export function resolutionMs(ticket: Pick<Reclamation, "status" | "created_at" | "resolved_at">): number | null {
  if (ticket.status !== "RESOLVED" || !ticket.created_at || !ticket.resolved_at) return null;
  const ms = new Date(ticket.resolved_at).getTime() - new Date(ticket.created_at).getTime();
  return Number.isFinite(ms) && ms >= 0 ? ms : null;
}

/** How long after it was resolved a request can still be reopened (also checked by the database). */
export const REOPEN_DAYS = 7;

/** Whether a request can be reopened now: resolved, less than REOPEN_DAYS ago. */
export function reopenable(ticket: Pick<Reclamation, "status" | "resolved_at">, at: number = Date.now()): boolean {
  if (ticket.status !== "RESOLVED" || !ticket.resolved_at) return false;
  return at - Date.parse(ticket.resolved_at) < REOPEN_DAYS * 24 * 3_600_000;
}

/** Longest note on what was done to resolve a request (also checked by the database). */
export const RESOLUTION_NOTE_MAX = 500;

/** Said when a request is marked resolved without a usable note. */
export const NOTE_NEEDED = `Dites ce qui a été fait, en ${RESOLUTION_NOTE_MAX} caractères au plus.`;

/** The note as it is stored, or null when there is none or it is too long. */
export function cleanResolutionNote(note: unknown): string | null {
  const text = typeof note === "string" ? note.trim() : "";
  return text && text.length <= RESOLUTION_NOTE_MAX ? text : null;
}

/** How many lines « Historique » shows at first, and adds each time. */
export const HISTORY_PAGE = 30;

/** Who did the work: whoever had the request, else whoever marked it resolved. */
export const doneBy = (ticket: Pick<Reclamation, "assigned_to" | "resolved_by">) => ticket.assigned_to?.full_name ?? ticket.resolved_by?.full_name;

/** A request's status as a status change leaves it: what an undo puts back. */
export type RequestStatusFields = Pick<Reclamation, "id" | "status" | "acknowledged_by_staff_id" | "assigned_staff_id" | "resolved_by_staff_id"> & {
  acknowledged_at: string | null;
  resolved_at: string | null;
};

export const REQUEST_STATUS_COLUMNS = "id, status, acknowledged_at, acknowledged_by_staff_id, assigned_staff_id, resolved_at, resolved_by_staff_id";

/**
 * What the request editor shows and saves. An edit or a delete sends these as the screen
 * had them; the server refuses if any changed since (lib/server/clash.ts), so a stale
 * screen never overwrites or deletes someone else's change.
 */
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

/** Checks a RequestSeen sent by a client (shape only; the database compares the values). */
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

/** How long « Annuler » stays possible after taking or resolving a request. */
export const UNDO_WINDOW_MS = 10 * 60_000;

/** Most requests one bulk action changes (each one may notify someone). */
export const BULK_MAX = 100;
/** Most rooms one bulk action changes: a whole hotel's plan, selected at once. */
export const ROOMS_BULK_MAX = 500;

/**
 * Why a request may not be put back to `before`, or null. Only one's own change, and
 * only a recent one: the request is now in progress (taken by `me`) or resolved (by
 * `me`) within the undo window; and `before` is an open state, earlier than now.
 */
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
