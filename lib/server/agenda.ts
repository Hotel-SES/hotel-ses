import "server-only";
import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { addDays } from "@/lib/calendar";
import { hotelWallTimeToISO } from "@/lib/datetime";
import type { Reminder } from "@/lib/reminders";
import { getOwnStaff } from "./session";

type Row = Omit<Reminder, "for_name" | "by_name"> & { recipient: { full_name: string } | null; author: { full_name: string } | null };

/**
 * The signed-in person's agenda between two hotel days (both included): the
 * reminders they are to receive (their own or left by a colleague) and those they
 * left for others. The database returns nothing else. Work time is the planning.
 */
export async function loadAgenda(from: string, to: string): Promise<{ staffId: number | null; reminders: Reminder[] }> {
  const me = await getOwnStaff();
  if (!me) return { staffId: null, reminders: [] };
  const supabase = createClient(await cookies());
  const { data, error } = await supabase
    .from("reminders")
    .select("id, staff_id, created_by_staff_id, title, note, remind_at, done_at, notified_at, recipient:staff!reminders_staff_id_fkey(full_name), author:staff!reminders_created_by_staff_id_fkey(full_name)")
    .gte("remind_at", hotelWallTimeToISO(`${from}T00:00`))
    .lt("remind_at", hotelWallTimeToISO(`${addDays(to, 1)}T00:00`))
    .order("remind_at");
  if (error) throw new Error(`Could not load the agenda: ${error.message}`);
  return {
    staffId: me.id,
    reminders: ((data ?? []) as unknown as Row[]).map(({ recipient, author, ...r }) => ({ ...r, for_name: recipient?.full_name ?? null, by_name: author?.full_name ?? null })),
  };
}
