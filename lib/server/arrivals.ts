import "server-only";
import { cookies } from "next/headers";
import type { GuestCheckin } from "@/lib/checkin";
import { createClient } from "@/utils/supabase/server";

const GUEST_SELECT =
  "id, party_id, is_lead, code, status, source, language, last_name, first_name, birth_date, nationality, document_type, document_number, phone, home_address, signature, departure_date, child_count, created_at, checked_in_at, room:rooms(room_number)";
const PAGE = 1000;
const DOCUMENTS_AT_ONCE = 100;

export async function countWaitingArrivals(): Promise<number | null> {
  const { count, error } = await createClient(await cookies()).from("guest_checkins").select("id", { count: "exact", head: true }).eq("status", "WAITING").eq("is_lead", true);
  if (error) console.error("Failed to count the waiting guest forms:", error);
  return error ? null : (count ?? 0);
}

async function everyPage(what: string, page: (from: number, to: number) => PromiseLike<{ data: unknown[] | null; error: { message: string } | null }>): Promise<GuestCheckin[]> {
  const all: unknown[] = [];
  for (;;) {
    const { data, error } = await page(all.length, all.length + PAGE - 1);
    if (error) throw new Error(`Could not load ${what}: ${error.message}`);
    all.push(...(data ?? []));
    if ((data?.length ?? 0) < PAGE) return all as GuestCheckin[];
  }
}

export async function loadArrivals() {
  const supabase = createClient(await cookies());
  const [waiting, staying] = await Promise.all([
    everyPage("the waiting guest forms", (from, to) => supabase.from("guest_checkins").select(GUEST_SELECT).eq("status", "WAITING").order("id", { ascending: false }).range(from, to)),
    everyPage("the guests in the hotel", (from, to) =>
      supabase.from("guest_checkins").select(`${GUEST_SELECT}, resident:residents!inner(status)`).eq("status", "CHECKED_IN").eq("resident.status", "ACTIVE").order("id", { ascending: false }).range(from, to)
    ),
  ]);
  const documents = [...new Set(waiting.map((g) => g.document_number))];
  const batches = Array.from({ length: Math.ceil(documents.length / DOCUMENTS_AT_ONCE) }, (_, i) => documents.slice(i * DOCUMENTS_AT_ONCE, (i + 1) * DOCUMENTS_AT_ONCE));
  const earlier = (
    await Promise.all(
      batches.map((batch) => everyPage("earlier stays", (from, to) => supabase.from("guest_checkins").select(GUEST_SELECT).eq("status", "CHECKED_IN").in("document_number", batch).order("id", { ascending: false }).range(from, to)))
    )
  ).flat();
  return { waiting, staying, earlier };
}
