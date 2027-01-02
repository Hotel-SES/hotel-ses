import { hotelDayNumber, hotelWallTimeToISO, parseWallTime } from "./datetime";
import type { PhotoMark } from "./photos";
import type { Tone } from "./rooms";

export const SERVICE_NOTE_MIN = 3;
export const SERVICE_NOTE_MAX = 500;
export const GUEST_SERVICES_PATH = "/services-clients";
export const READY_TAB_LINK = `${GUEST_SERVICES_PATH}?onglet=prets`;

export const GUEST_LEVELS = {
  STANDARD: { label: "Standard", tone: "neutral" },
  VIP: { label: "VIP", tone: "warning" },
  TOP_VIP: { label: "Top VIP", tone: "danger" },
} as const satisfies Record<string, { label: string; tone: Tone }>;
export type GuestLevel = keyof typeof GUEST_LEVELS;
export const isGuestLevel = (level: unknown): level is GuestLevel => typeof level === "string" && Object.hasOwn(GUEST_LEVELS, level);

const RANK: Record<GuestLevel, number> = { TOP_VIP: 0, VIP: 1, STANDARD: 2 };

export interface GuestService {
  id: number;
  type: string;
  guest_level: GuestLevel;
  note: string;
  due_at: string;
  status: "OPEN" | "DONE";
  created_at: string;
  closed_at: string | null;
  done_note: string | null;
  room: { id: number; room_number: string };
  created_by: { full_name: string } | null;
  closed_by: { full_name: string } | null;
  photos: PhotoMark[];
}

export interface ServiceDraft {
  roomId: number;
  type: string;
  level: GuestLevel;
  note: string;
  due: string;
}

export interface ServiceRow {
  room_id: number;
  type: string;
  guest_level: GuestLevel;
  note: string;
  due_at: string;
}

export const rowOf = (s: GuestService): ServiceRow => ({ room_id: s.room.id, type: s.type, guest_level: s.guest_level, note: s.note, due_at: s.due_at });

const sameInstant = (a: string, b: string) => Date.parse(a) === Date.parse(b);

export function checkService(draft: ServiceDraft, now: number, seen?: ServiceRow): { row: ServiceRow } | { problem: string } {
  const { roomId, type, level, note, due } = draft ?? {};
  if (!Number.isSafeInteger(roomId) || roomId <= 0) return { problem: "Choisissez une chambre." };
  if (typeof type !== "string" || !type) return { problem: "Choisissez le service demandé." };
  if (!isGuestLevel(level)) return { problem: "Choisissez le type de client." };
  const text = typeof note === "string" ? note.trim() : "";
  if (text.length < SERVICE_NOTE_MIN) return { problem: "Précisez ce que le client souhaite." };
  if (text.length > SERVICE_NOTE_MAX) return { problem: `${SERVICE_NOTE_MAX} caractères au plus.` };
  if (typeof due !== "string" || !parseWallTime(due)) return { problem: "Choisissez la date et l’heure." };
  const dueAt = hotelWallTimeToISO(due);
  if (seen && sameInstant(dueAt, seen.due_at)) return { row: { room_id: roomId, type, guest_level: level, note: text, due_at: seen.due_at } };
  if (Date.parse(dueAt) <= now) return { problem: "Cette heure est déjà passée." };
  return { row: { room_id: roomId, type, guest_level: level, note: text, due_at: dueAt } };
}

const PERIODS = ["En retard", "Aujourd’hui", "Demain", "Plus tard"] as const;
export type ServicePeriod = (typeof PERIODS)[number];

export function periodOf(dueAt: string, now: number): ServicePeriod {
  if (Date.parse(dueAt) <= now) return "En retard";
  const days = hotelDayNumber(dueAt) - hotelDayNumber(now);
  return days === 0 ? "Aujourd’hui" : days === 1 ? "Demain" : "Plus tard";
}

type Planned = Pick<GuestService, "id" | "due_at" | "guest_level">;

export function byPeriod<T extends Planned>(services: readonly T[], now: number): { period: ServicePeriod; services: T[] }[] {
  const order = (a: T, b: T) => RANK[a.guest_level] - RANK[b.guest_level] || Date.parse(a.due_at) - Date.parse(b.due_at) || a.id - b.id;
  return PERIODS.map((period) => ({ period, services: services.filter((s) => periodOf(s.due_at, now) === period).sort(order) })).filter((g) => g.services.length > 0);
}

export const CLOSE_REFUSED: Record<string, string> = {
  gone: "Ce service a été supprimé entre-temps.",
  done: "Ce service est déjà prêt.",
  cancelled: "Ce service a été annulé entre-temps.",
  no_photo: "Ajoutez au moins une photo : c’est la réponse envoyée à la réception et à la direction.",
};

export const servicePhotoUrl = (id: number) => `/service-photos/${id}`;
export const servicePhotoFolder = (serviceId: number) => `service-${serviceId}`;
