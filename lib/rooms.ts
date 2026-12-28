import type { HotelRoom, Reclamation } from "@/utils/roomsData";
import { isOpenTicket } from "@/lib/tickets";
import { plural } from "@/lib/format";

export type Tone = "neutral" | "success" | "warning" | "danger" | "info" | "special";

export interface RoomTicketStats {
  total: number;
  open: number;
  /** Highest open priority, if any */
  urgent: boolean;
}

/** One pass over the tickets: stats per room id (O(tickets), not O(rooms x tickets)). */
export function ticketStatsByRoom(tickets: readonly Reclamation[]): Map<number, RoomTicketStats> {
  const map = new Map<number, RoomTicketStats>();
  for (const t of tickets) {
    if (t.room_id === null) continue;
    let s = map.get(t.room_id);
    if (!s) map.set(t.room_id, (s = { total: 0, open: 0, urgent: false }));
    s.total++;
    if (isOpenTicket(t)) {
      s.open++;
      if (t.priority === "EMERGENCY" || t.priority === "HIGH") s.urgent = true;
    }
  }
  return map;
}

export const CLEANING_LABEL: Record<HotelRoom["cleaning_status"], string> = {
  CLEAN: "Propre",
  DIRTY: "À nettoyer",
  CLEANING: "En nettoyage",
  INSPECTING: "En contrôle",
};

export const CLEANING_TONE: Record<HotelRoom["cleaning_status"], Tone> = {
  CLEAN: "success",
  DIRTY: "danger",
  CLEANING: "warning",
  INSPECTING: "info",
};

/** A room that takes no client for now. */
export const isOutOfService = (room: Pick<HotelRoom, "out_of_service_at">) => Boolean(room.out_of_service_at);

/** The one status a room tile shows first: what needs action wins. */
export function roomHeadline(room: HotelRoom, stats?: RoomTicketStats): { label: string; tone: Tone } {
  if (isOutOfService(room)) return { label: "Hors service", tone: "special" };
  if (stats?.urgent) return { label: "Urgence", tone: "danger" };
  if (stats && stats.open > 0) return { label: plural(stats.open, "problème ouvert", "problèmes ouverts"), tone: "warning" };
  if (room.cleaning_status !== "CLEAN") return { label: CLEANING_LABEL[room.cleaning_status], tone: CLEANING_TONE[room.cleaning_status] };
  return { label: room.is_occupied ? "Occupée" : "Prête", tone: room.is_occupied ? "info" : "success" };
}

/** "Étage 2", "Rez-de-chaussée", "Sous-sol", "Sous-sol 2". */
export function floorLabel(floor: number): string {
  if (floor === 0) return "Rez-de-chaussée";
  if (floor === -1) return "Sous-sol";
  if (floor < 0) return `Sous-sol ${-floor}`;
  return `Étage ${floor}`;
}

/** A block's name from its code (the list 'block', useBlocks()). */
export type BlockName = (code: string) => string;

/** Housekeeping cycle: each step leads to the next. */
export const NEXT_CLEANING: Record<HotelRoom["cleaning_status"], HotelRoom["cleaning_status"]> = {
  DIRTY: "CLEANING",
  CLEANING: "INSPECTING",
  INSPECTING: "CLEAN",
  CLEAN: "DIRTY",
};

export interface RoomStatusCounts {
  occupied: number;
  vacant: number;
  /** Vacant and clean: ready to sell. */
  vacantClean: number;
  vacantDirty: number;
  /** Dirty, occupied or not. */
  dirty: number;
  /** Vacant and being cleaned or inspected. */
  inCleaning: number;
  /** Vacant and out of service: in none of the other vacant counts. */
  outOfService: number;
}

/** One pass over the rooms. occupied + vacantClean + vacantDirty + inCleaning + outOfService is an exact partition. */
export function roomStatusCounts(rooms: readonly Pick<HotelRoom, "is_occupied" | "cleaning_status" | "out_of_service_at">[]): RoomStatusCounts {
  let occupied = 0;
  let vacant = 0;
  let vacantClean = 0;
  let vacantDirty = 0;
  let dirty = 0;
  let outOfService = 0;
  for (const r of rooms) {
    if (!r.is_occupied && isOutOfService(r)) {
      outOfService++;
      continue;
    }
    if (r.is_occupied) occupied++;
    else {
      vacant++;
      if (r.cleaning_status === "CLEAN") vacantClean++;
      if (r.cleaning_status === "DIRTY") vacantDirty++;
    }
    if (r.cleaning_status === "DIRTY") dirty++;
  }
  return { occupied, vacant, vacantClean, vacantDirty, dirty, inCleaning: vacant - vacantClean - vacantDirty, outOfService };
}

/** Room status filters shared by every Rooms view (and the dashboard deep links). */
export type RoomFilter = "ALL" | "ATTENTION" | "OCCUPIED" | "VACANT" | "VACANT_CLEAN" | "IN_CLEANING" | "DIRTY" | "OUT_OF_SERVICE";

export function matchesRoomFilter(room: HotelRoom, filter: RoomFilter, stats?: RoomTicketStats): boolean {
  const out = isOutOfService(room);
  switch (filter) {
    case "OUT_OF_SERVICE":
      return out;
    case "ATTENTION":
      return out || room.cleaning_status === "DIRTY" || (stats?.open ?? 0) > 0;
    case "OCCUPIED":
      return Boolean(room.is_occupied);
    case "VACANT":
      return !room.is_occupied && !out;
    case "VACANT_CLEAN":
      return !room.is_occupied && !out && room.cleaning_status === "CLEAN";
    case "IN_CLEANING":
      return !room.is_occupied && !out && (room.cleaning_status === "CLEANING" || room.cleaning_status === "INSPECTING");
    case "DIRTY":
      return room.cleaning_status === "DIRTY" && (Boolean(room.is_occupied) || !out);
    default:
      return true;
  }
}

/** Stay states the front desk can set (check in / check out). */
export type StayState = "OCCUPIED" | "VACANT_DIRTY";

/** The one stay change that fits the room: a free room gets an arrival, an occupied one a departure. */
export const nextStay = (room: Pick<HotelRoom, "is_occupied">): StayState => (room.is_occupied ? "VACANT_DIRTY" : "OCCUPIED");

/** Optimistic room patch after a successful stay change. */
export const STAY_RESULT: Record<StayState, Partial<HotelRoom>> = {
  OCCUPIED: { is_occupied: true },
  VACANT_DIRTY: { is_occupied: false, cleaning_status: "DIRTY" },
};

export const STAY_MESSAGE: Record<StayState, string> = {
  OCCUPIED: "arrivée enregistrée",
  VACANT_DIRTY: "départ enregistré, chambre à nettoyer",
};

/** Floor filter options: "All floors" plus every floor present, ascending. */
export function floorOptions(rooms: readonly Pick<HotelRoom, "floor">[]): { value: "ALL" | number; label: string }[] {
  const floors = [...new Set(rooms.map((r) => r.floor))].sort((a, b) => a - b);
  return [{ value: "ALL", label: "Tous les étages" }, ...floors.map((f) => ({ value: f, label: floorLabel(f) }))];
}

/** Block filter options from the rooms present, in the list's order (« Tous les blocs », « Bloc A », …). */
export function blockOptions(rooms: readonly Pick<HotelRoom, "block">[], name: BlockName, order: (code: string) => number): { value: string; label: string }[] {
  const blocks = [...new Set(rooms.map((r) => r.block).filter(Boolean))].sort((a, b) => order(a) - order(b) || a.localeCompare(b));
  return [{ value: "ALL", label: "Tous les blocs" }, ...blocks.map((b) => ({ value: b, label: name(b) }))];
}

export type RoomSide = { side: "even" | "odd" | "all"; label: string; from: string; to: string; rooms: HotelRoom[] };
export type RoomBlock = { block: string; label: string; rooms: HotelRoom[]; sides: RoomSide[] };
export type RoomFloor = { floor: number; rooms: HotelRoom[]; blocks: RoomBlock[] };

/** Which side of a corridor a number is on, when the hotel splits them: the parity of its digits ("12B" is even; no digit counts as odd). */
export const roomParity = (number: string): "odd" | "even" => (parseInt(number.replace(/[^0-9]/g, ""), 10) % 2 === 0 ? "even" : "odd");

/** Corridor sides, when the hotel splits them by parity: odd numbers on the left, even on the right; left first. */
const SIDES = [
  { side: "odd", label: "Côté gauche · impairs" },
  { side: "even", label: "Côté droit · pairs" },
] as const;

/** How the hotel's plan is drawn: block names and order (the list 'block'), corridors by parity or not. */
export interface LayoutOptions {
  blockName: BlockName;
  blockOrder: (code: string) => number;
  /** Each corridor split into odd and even numbers (hotels.room_sides_by_parity). */
  sidesByParity: boolean;
}

/** Room numbers in reading order: 2 before 10, « 12A » after « 12 ». */
const byNumber = (a: HotelRoom, b: HotelRoom) => a.room_number.localeCompare(b.room_number, "fr", { numeric: true });

/**
 * Rooms as they are built: floor → block → corridor side (or one row), each in number
 * order. Works for any numbering (gaps, letters): it reads floor, block and the number.
 */
export function roomLayout(rooms: readonly HotelRoom[], { blockName, blockOrder, sidesByParity }: LayoutOptions): RoomFloor[] {
  const floors = new Map<number, Map<string, HotelRoom[]>>();
  for (const r of rooms) {
    const blocks = floors.get(r.floor) ?? new Map<string, HotelRoom[]>();
    const list = blocks.get(r.block) ?? [];
    list.push(r);
    blocks.set(r.block, list);
    floors.set(r.floor, blocks);
  }
  return [...floors.entries()]
    .sort((a, b) => a[0] - b[0])
    .map(([floor, blocks]) => {
      const blockList = [...blocks.entries()]
        .sort((a, b) => blockOrder(a[0]) - blockOrder(b[0]) || a[0].localeCompare(b[0]))
        .map(([block, list]) => {
          const sorted = [...list].sort(byNumber);
          const span = (side: RoomSide["side"], label: string, sideRooms: HotelRoom[]): RoomSide => ({ side, label, from: sideRooms[0]?.room_number ?? "", to: sideRooms.at(-1)?.room_number ?? "", rooms: sideRooms });
          // « 12A » counts by its digits (12: even)
          const sides = sidesByParity
            ? SIDES.map(({ side, label }) => span(side, label, sorted.filter((r) => roomParity(r.room_number) === side))).filter((s) => s.rooms.length > 0)
            : [span("all", "Chambres", sorted)];
          return { block, label: blockName(block), rooms: sorted, sides };
        });
      return { floor, rooms: blockList.flatMap((b) => b.rooms), blocks: blockList };
    });
}

/** "Étage 1 · Bloc A". */
export const roomLocation = (room: Pick<HotelRoom, "floor" | "block">, blockName: BlockName) => `${floorLabel(room.floor)} · ${blockName(room.block)}`;

/** Whether a ticket belongs to a room (by id, or by room number for joined rows without an id). */
export const isTicketForRoom = (t: Pick<Reclamation, "room_id"> & { room?: { room_number?: string | null } | null }, room: Pick<HotelRoom, "id" | "room_number">) =>
  t.room_id === room.id || t.room?.room_number === room.room_number;

/** Floors a room can be on: basements down to -5, up to 200 (the database checks the same). */
export const FLOOR_MIN = -5;
export const FLOOR_MAX = 200;
/** How many rooms one « Ajouter des chambres » may create. */
export const ROOM_RANGE_MAX = 500;

/** Why a room number is refused, or null: 1 to 10 letters, digits or dashes (« 1005 », « 12A », « V-3 »). */
export function roomNumberProblem(number: string): string | null {
  return /^[A-Za-z0-9-]{1,10}$/.test(number) ? null : "Numéro non valide : 1 à 10 lettres, chiffres ou tirets.";
}

/** Why a floor is refused, or null. */
export function floorProblem(floor: number): string | null {
  return Number.isInteger(floor) && floor >= FLOOR_MIN && floor <= FLOOR_MAX ? null : `Étage non valide : un nombre de ${FLOOR_MIN} à ${FLOOR_MAX} (0 : rez-de-chaussée).`;
}

/** A run of rooms to create: every number from `from` to `to`, or every other one. */
export interface RoomRange {
  from: number;
  to: number;
  /** 1: every number; 2: every other one (one side of a corridor). */
  step: 1 | 2;
  /** Leave out the numbers ending so (« 13 »); empty: none. */
  skipEnding: string;
}

/** The numbers of a run, or why it is refused. */
export function rangeNumbers({ from, to, step, skipEnding }: RoomRange): { numbers: string[] } | { problem: string } {
  if (!Number.isInteger(from) || !Number.isInteger(to) || from < 0 || to < from) return { problem: "Indiquez un premier et un dernier numéro, le premier plus petit." };
  if (step !== 1 && step !== 2) return { problem: "Pas non valide." };
  const ending = skipEnding.trim();
  if (ending && !/^\d{1,3}$/.test(ending)) return { problem: "La fin à exclure est de 1 à 3 chiffres." };
  const numbers: string[] = [];
  for (let n = from; n <= to; n += step) {
    const text = String(n);
    if (ending && text.endsWith(ending)) continue;
    if (roomNumberProblem(text)) return { problem: `Le numéro ${text} est trop long.` };
    numbers.push(text);
    if (numbers.length > ROOM_RANGE_MAX) return { problem: `${ROOM_RANGE_MAX} chambres au plus à la fois.` };
  }
  return numbers.length ? { numbers } : { problem: "Aucun numéro dans cet intervalle." };
}

/**
 * A change to several rooms leaves alone those changed since the screen loaded them
 * (app/bulk-actions.ts): how the message says it, or "" when none were.
 */
export function skippedRoomsNote(n: number): string {
  if (!n) return "";
  return n > 1 ? `${n} chambres modifiées entre-temps sont restées telles quelles.` : "1 chambre modifiée entre-temps est restée telle quelle.";
}
