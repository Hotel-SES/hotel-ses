"use server";

import { can } from "@/lib/permissions";
import { db } from "@/lib/server/actions-kit";
import { getSession } from "@/lib/server/session";
import { SEARCH_MAX, likePattern, type SearchHits } from "@/lib/search";

const ROOMS_SHOWN = 6;
const REQUESTS_SHOWN = 6;
const PEOPLE_SHOWN = 6;

/**
 * The search of the top bar (⌘K): rooms, requests and people matching the words
 * typed, each only for an account that may open them (lib/permissions.ts), and read
 * under its own row rules. Pages are matched in the browser (they are already known).
 */
export async function searchApp(query: string): Promise<SearchHits> {
  const none: SearchHits = { rooms: [], requests: [], people: [] };
  const session = await getSession();
  const q = query.trim().slice(0, SEARCH_MAX);
  if (!session || !q) return none;
  const rights = session.rights;
  const supabase = await db();
  const contains = likePattern(q, "contains");
  const starts = likePattern(q, "starts");
  const number = /^#?\d+$/.test(q) ? q.replace("#", "") : null;

  const rooms = async () => {
    if (!can(rights, "rooms.view")) return [];
    const { data, error } = await supabase.from("rooms").select("id, room_number, floor, is_occupied, cleaning_status, out_of_service_at").ilike("room_number", starts).order("room_number").limit(ROOMS_SHOWN);
    if (error) console.error("Search rooms failed:", error);
    return data ?? [];
  };

  const requests = async () => {
    if (!can(rights, "requests.view")) return [];
    const columns = "id, status, priority, department, category, other_problem, description, created_at, room:rooms!inner(room_number)";
    // the problems whose name matches: requests are stored with the problem's code
    const { data: problems } = await supabase.from("list_items").select("code").eq("list", "problem").ilike("label", contains).limit(20);
    const codes = (problems ?? []).map((p) => p.code as string);
    const found = await Promise.all([
      supabase.from("reclamations").select(columns).ilike("description", contains).order("created_at", { ascending: false }).limit(REQUESTS_SHOWN),
      supabase.from("reclamations").select(columns).ilike("other_problem", contains).order("created_at", { ascending: false }).limit(REQUESTS_SHOWN),
      codes.length ? supabase.from("reclamations").select(columns).in("category", codes).order("created_at", { ascending: false }).limit(REQUESTS_SHOWN) : null,
      number ? supabase.from("reclamations").select(columns).ilike("room.room_number", `${number}%`).order("created_at", { ascending: false }).limit(REQUESTS_SHOWN) : null,
      number ? supabase.from("reclamations").select(columns).eq("id", Number(number)).limit(1) : null,
    ]);
    const byId = new Map<number, SearchHits["requests"][number]>();
    for (const result of found) {
      if (!result) continue;
      if (result.error) console.error("Search requests failed:", result.error);
      for (const row of (result.data ?? []) as unknown as (Omit<SearchHits["requests"][number], "room_number"> & { room: { room_number: string } | null })[]) {
        const { room, ...rest } = row;
        byId.set(row.id, { ...rest, room_number: room?.room_number ?? "" });
      }
    }
    // open ones first, then the most recent
    return [...byId.values()]
      .sort((a, b) => Number(a.status === "RESOLVED") - Number(b.status === "RESOLVED") || b.created_at.localeCompare(a.created_at))
      .slice(0, REQUESTS_SHOWN);
  };

  const people = async () => {
    // HR opens the directory, IT the accounts; nobody else has a list of people to open
    const directory = can(rights, "staff.manage") ? "staff" : can(rights, "accounts.manage") ? "accounts" : null;
    if (!directory) return [];
    const { data, error } = await supabase.from("staff").select("id, full_name, role, department, username").is("approval_requested_at", null).ilike("full_name", contains).order("full_name").limit(PEOPLE_SHOWN);
    if (error) console.error("Search people failed:", error);
    return (data ?? []).map((p) => ({ ...p, directory }) as SearchHits["people"][number]);
  };

  const [r, t, p] = await Promise.all([rooms(), requests(), people()]);
  return { rooms: r as SearchHits["rooms"], requests: t, people: p };
}
