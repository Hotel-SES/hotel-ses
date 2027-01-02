import { CLEANING_LABEL, isOutOfService } from "./rooms";
import { ROOM_TYPES, ROOM_TYPE_ORDER, type RoomType } from "./room-types";
import type { HotelRoom } from "@/utils/roomsData";

export const FLOOR_REPORT_PATH = "/rapport-etages";
export const FLOOR_REPORT_TEXT_MAX = 200;
const ROWS_MAX = 60;

export interface LateRoom {
  room: string;
  until: string;
}
export interface DayUse {
  room: string;
  from: string;
  to: string;
}
export interface ShowerTurn {
  guest: string;
  shower: string;
  from: string;
  to: string;
}
export interface ReportedObject {
  id: number;
  object: string;
  found: string;
  left: string;
}

export interface FloorReportContent {
  ready: Record<RoomType, string[]>;
  late: LateRoom[];
  dayUse: DayUse[];
  showers: ShowerTurn[];
  redCard: string[];
  refused: string[];
  passes: string;
  linen: string;
  bedding: string;
}

export interface FloorReport {
  id: number;
  day: string;
  version: number;
  status: "DRAFT" | "SIGNED";
  content: FloorReportContent;
  objects: ReportedObject[];
  updated_at: string;
  signed_at: string | null;
  signed_name: string | null;
}

export type SignedDay = Pick<FloorReport, "day" | "version"> & { signed_at: string; signed_name: string | null };

export const emptyReport = (): FloorReportContent => ({ ready: { DOUBLE: [], TRIPLE: [], QUADRUPLE: [] }, late: [], dayUse: [], showers: [], redCard: [], refused: [], passes: "", linen: "", bedding: "" });

const isTime = (value: unknown): value is string => typeof value === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
const word = (value: unknown, max = FLOOR_REPORT_TEXT_MAX) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : "");
const roomOf = (value: unknown) => word(value, 10);
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value.slice(0, ROWS_MAX) : []);
const fields = (value: unknown) => (typeof value === "object" && value !== null ? value : {}) as Record<string, unknown>;
const numbers = (value: unknown) => [...new Set(list(value).map(roomOf).filter(Boolean))];

export function readReport(raw: unknown): FloorReportContent {
  const r = fields(raw);
  const ready = fields(r.ready);
  const rows = <T>(value: unknown, read: (row: Record<string, unknown>) => T, complete: (row: T) => boolean) => list(value).map((row) => read(fields(row))).filter(complete);
  return {
    ready: { DOUBLE: numbers(ready.DOUBLE), TRIPLE: numbers(ready.TRIPLE), QUADRUPLE: numbers(ready.QUADRUPLE) },
    late: rows(r.late, (x) => ({ room: roomOf(x.room), until: x.until as string }), (x) => x.room !== "" && isTime(x.until)),
    dayUse: rows(r.dayUse, (x) => ({ room: roomOf(x.room), from: x.from as string, to: x.to as string }), (x) => x.room !== "" && isTime(x.from) && isTime(x.to)),
    showers: rows(r.showers, (x) => ({ guest: roomOf(x.guest), shower: roomOf(x.shower), from: x.from as string, to: x.to as string }), (x) => x.guest !== "" && x.shower !== "" && isTime(x.from) && isTime(x.to)),
    redCard: numbers(r.redCard),
    refused: numbers(r.refused),
    passes: word(r.passes),
    linen: word(r.linen),
    bedding: word(r.bedding),
  };
}

export const readObjects = (raw: unknown): ReportedObject[] => list(fields(raw).objects).map((o) => ({ id: Number(fields(o).id) || 0, object: word(fields(o).object), found: word(fields(o).found), left: word(fields(o).left) }));

export function timesProblem(from: string, to: string): string | null {
  if (!isTime(from) || !isTime(to)) return "Indiquez les deux heures.";
  return from < to ? null : "L’heure de fin doit suivre l’heure de début.";
}
export const timeProblem = (time: string) => (isTime(time) ? null : "Indiquez l’heure.");

export const findRoom = (rooms: readonly HotelRoom[], number: string) => rooms.find((r) => r.room_number.toLowerCase() === number.trim().toLowerCase());

export function splitRooms(text: string, rooms: readonly HotelRoom[]): { known: string[]; unknown: string[] } {
  const known: string[] = [];
  const unknown: string[] = [];
  for (const number of text.split(/[\s,;/]+/).filter(Boolean)) {
    const room = findRoom(rooms, number);
    if (!room) unknown.push(number);
    else if (!known.includes(room.room_number)) known.push(room.room_number);
  }
  return { known, unknown };
}

export function lendRefusal(room: HotelRoom | undefined): string | null {
  if (!room) return "Cette chambre n’existe pas.";
  if (isOutOfService(room)) return `La ${room.room_number} est hors service.`;
  return room.is_occupied ? `La ${room.room_number} est occupée.` : null;
}

export function readyRefusal(room: HotelRoom | undefined, type: RoomType): string | null {
  const refusal = lendRefusal(room);
  if (!room || refusal) return refusal;
  if (room.cleaning_status !== "CLEAN") return `La ${room.room_number} n’est pas prête : ${CLEANING_LABEL[room.cleaning_status].toLowerCase()}.`;
  if (room.room_type && room.room_type !== type) return `La ${room.room_number} est une ${ROOM_TYPES[room.room_type].label.toLowerCase()}.`;
  return null;
}

export const readyListed = (content: FloorReportContent) => new Set(ROOM_TYPE_ORDER.flatMap((type) => content.ready[type]));

export function readyChoices(rooms: readonly HotelRoom[], type: RoomType, content: FloorReportContent): { typed: HotelRoom[]; untyped: HotelRoom[] } {
  const taken = readyListed(content);
  const free = rooms.filter((r) => !taken.has(r.room_number) && readyRefusal(r, type) === null);
  return { typed: free.filter((r) => r.room_type === type), untyped: free.filter((r) => !r.room_type) };
}

export function isBlank(content: FloorReportContent): boolean {
  const { ready, passes, linen, bedding, ...lists } = content;
  return ![...Object.values(ready), ...Object.values(lists)].some((l) => l.length > 0) && !passes && !linen && !bedding;
}

export function signProblem(content: FloorReportContent, rooms: readonly HotelRoom[], before?: FloorReportContent): string | null {
  const kept = before ? readyListed(before) : new Set<string>();
  const seen = new Set<string>();
  for (const type of ROOM_TYPE_ORDER)
    for (const number of content.ready[type]) {
      if (seen.has(number)) return `La ${number} est indiquée deux fois parmi les chambres prêtes.`;
      seen.add(number);
      const refusal = kept.has(number) ? null : readyRefusal(findRoom(rooms, number), type);
      if (refusal) return `${refusal} Retirez-la des chambres prêtes.`;
    }
  const named = [...content.late.map((l) => l.room), ...content.dayUse.map((d) => d.room), ...content.showers.flatMap((s) => [s.guest, s.shower]), ...content.redCard, ...content.refused];
  const unknown = named.find((number) => !findRoom(rooms, number));
  if (unknown) return `La chambre ${unknown} n’existe pas.`;
  if ([...content.dayUse, ...content.showers].some((t) => timesProblem(t.from, t.to))) return "Une heure de fin précède son heure de début.";
  if (content.showers.some((s) => s.guest === s.shower)) return "La chambre du client et la chambre douche sont la même.";
  return null;
}

export const SAVE_REFUSED: Record<string, string> = {
  day_over: "La journée de ce rapport est terminée. Ouvrez celui d’aujourd’hui.",
  changed: "Un collègue a modifié ou signé ce rapport entre-temps. Votre dernière modification n’est pas enregistrée : voici sa version.",
};

export const latestPerDay = (signed: readonly SignedDay[]): SignedDay[] => {
  const days = new Map<string, SignedDay>();
  for (const s of signed) if ((days.get(s.day)?.version ?? 0) < s.version) days.set(s.day, s);
  return [...days.values()].sort((a, b) => b.day.localeCompare(a.day));
};
