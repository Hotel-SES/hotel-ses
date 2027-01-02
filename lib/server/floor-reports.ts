import "server-only";
import { cookies } from "next/headers";
import { readObjects, readReport, type FloorReport, type SignedDay } from "@/lib/floor-report";
import type { LostItem } from "@/lib/lost-items";
import { createClient } from "@/utils/supabase/server";

const ITEM_SELECT =
  "id, object, found_where, left_where, photo_path, created_at, reported_on, returned_at, returned_to, created_by:staff!created_by_staff_id(full_name), returned_by:staff!returned_by_staff_id(full_name)";
const PAST_SHOWN = 400;
const RETURNED_SHOWN = 200;

const client = async () => createClient(await cookies());

export async function loadDayReports(day: string): Promise<FloorReport[]> {
  const { data, error } = await (await client()).from("floor_reports").select("id, day, version, status, content, updated_at, signed_at, signed_name").eq("day", day).order("version", { ascending: false });
  if (error) throw new Error(`Could not load the floor report of ${day}: ${error.message}`);
  return data.map((row) => ({ ...row, content: readReport(row.content), objects: readObjects(row.content) })) as FloorReport[];
}

export async function loadSignedDays(): Promise<SignedDay[]> {
  const { data, error } = await (await client()).from("floor_reports").select("day, version, signed_at, signed_name").eq("status", "SIGNED").order("day", { ascending: false }).order("version", { ascending: false }).limit(PAST_SHOWN);
  if (error) throw new Error(`Could not load the past floor reports: ${error.message}`);
  return data as SignedDay[];
}

export async function loadReportItems(day: string): Promise<LostItem[]> {
  const { data, error } = await (await client()).from("lost_items").select(ITEM_SELECT).or(`reported_on.eq.${day},and(reported_on.is.null,returned_at.is.null)`).order("id");
  if (error) throw new Error(`Could not load the lost items of ${day}: ${error.message}`);
  return data as unknown as LostItem[];
}

export async function loadLostItems(): Promise<{ kept: LostItem[]; returned: LostItem[] }> {
  const supabase = await client();
  const [kept, returned] = await Promise.all([
    supabase.from("lost_items").select(ITEM_SELECT).is("returned_at", null).order("created_at", { ascending: false }),
    supabase.from("lost_items").select(ITEM_SELECT).not("returned_at", "is", null).order("returned_at", { ascending: false }).limit(RETURNED_SHOWN),
  ]);
  const error = kept.error ?? returned.error;
  if (error) throw new Error(`Could not load the lost items: ${error.message}`);
  return { kept: kept.data as unknown as LostItem[], returned: returned.data as unknown as LostItem[] };
}
