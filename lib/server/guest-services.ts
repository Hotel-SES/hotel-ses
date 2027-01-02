import "server-only";
import { cookies } from "next/headers";
import type { GuestService } from "@/lib/guest-services";
import { createClient } from "@/utils/supabase/server";

const SERVICE_SELECT =
  "id, type, guest_level, note, due_at, status, created_at, closed_at, done_note, room:rooms(id, room_number), created_by:staff!created_by_staff_id(full_name), closed_by:staff!closed_by_staff_id(full_name), photos:guest_service_photos(id, created_at)";
const READY_SHOWN = 200;

const services = async () => createClient(await cookies()).from("guest_services");

export async function loadGuestServices(): Promise<{ open: GuestService[]; ready: GuestService[] }> {
  const [open, ready] = await Promise.all([
    (await services()).select(SERVICE_SELECT).eq("status", "OPEN").order("due_at"),
    (await services()).select(SERVICE_SELECT).eq("status", "DONE").order("closed_at", { ascending: false }).limit(READY_SHOWN),
  ]);
  const error = open.error ?? ready.error;
  if (error) throw new Error(`Could not load the guest services: ${error.message}`);
  return { open: open.data as unknown as GuestService[], ready: ready.data as unknown as GuestService[] };
}

export async function countOpenGuestServices(): Promise<number> {
  const { count, error } = await (await services()).select("id", { count: "exact", head: true }).eq("status", "OPEN");
  if (error) console.error("Failed to count the guest services to prepare:", error);
  return count ?? 0;
}
