import type { HotelRoom, Reclamation } from "@/utils/roomsData";

/** Longest search sent to the server. */
export const SEARCH_MAX = 60;

/** What the search of the top bar finds on the server (app/search-actions.ts). */
export interface SearchHits {
  rooms: Pick<HotelRoom, "id" | "room_number" | "floor" | "is_occupied" | "cleaning_status" | "out_of_service_at">[];
  requests: (Pick<Reclamation, "id" | "status" | "priority" | "department" | "category" | "other_problem" | "description"> & { created_at: string; room_number: string })[];
  /** `directory`: where the person opens (HR: Personnel; IT: Comptes). */
  people: { id: number; full_name: string; role: string; department: string; username: string | null; directory: "staff" | "accounts" }[];
}

/**
 * An ILIKE pattern for words typed by someone: `%`, `_` and `\` match themselves, not
 * any text. `starts`: the value begins with the words; `contains`: anywhere.
 */
export function likePattern(words: string, where: "starts" | "contains"): string {
  const literal = words.replace(/[\\%_]/g, (c) => `\\${c}`);
  return where === "starts" ? `${literal}%` : `%${literal}%`;
}

/**
 * Accents dropped, nothing else changed: « Élodie Saïd » -> « Elodie Said ». Only the
 * combining marks go (U+0300–U+036F), not lone signs such as ` ´ ^ (foldLabel reads them).
 */
export function stripAccents(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

/** Lower case, accents dropped, spaces collapsed: « Réception » matches « recep ». */
export function fold(text: string): string {
  return stripAccents(text).toLowerCase().replace(/\s+/g, " ").trim();
}

/** Whether every word typed is found in the text (any order, accents ignored). */
export function matchesWords(text: string, query: string): boolean {
  const words = fold(query).split(" ").filter(Boolean);
  if (!words.length) return false;
  const haystack = fold(text);
  return words.every((w) => haystack.includes(w));
}
