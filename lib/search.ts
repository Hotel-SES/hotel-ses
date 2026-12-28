import type { HotelRoom, Reclamation } from "@/utils/roomsData";

export const SEARCH_MAX = 60;

export interface SearchHits {
  rooms: Pick<HotelRoom, "id" | "room_number" | "floor" | "is_occupied" | "cleaning_status" | "out_of_service_at">[];
  requests: (Pick<Reclamation, "id" | "status" | "priority" | "department" | "category" | "other_problem" | "description"> & { created_at: string; room_number: string })[];
  people: { id: number; full_name: string; role: string; department: string; username: string | null; directory: "staff" | "accounts" }[];
}

export function likePattern(words: string, where: "starts" | "contains"): string {
  const literal = words.replace(/[\\%_]/g, (c) => `\\${c}`);
  return where === "starts" ? `${literal}%` : `%${literal}%`;
}

export function stripAccents(text: string): string {
  return text.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

export function fold(text: string): string {
  return stripAccents(text).toLowerCase().replace(/\s+/g, " ").trim();
}

export function matchesWords(text: string, query: string): boolean {
  const words = fold(query).split(" ").filter(Boolean);
  if (!words.length) return false;
  const haystack = fold(text);
  return words.every((w) => haystack.includes(w));
}
