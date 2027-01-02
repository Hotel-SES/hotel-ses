import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { createAdminClient } from "@/utils/supabase/admin";
import type { Department, HotelRoom, LinkedRequest, Reclamation, Staff } from "@/utils/roomsData";
import { loadMoveInto } from "@/lib/server/room-moves";
import { can, type Rights } from "@/lib/permissions";

export const TICKET_SELECT =
  "*, room:rooms(room_number), resident:residents(first_name, last_name), created_by:staff!created_by_staff_id(full_name, role, username), assigned_to:staff!assigned_staff_id(full_name, role, username), acknowledged_by:staff!acknowledged_by_staff_id(full_name, username), resolved_by:staff!resolved_by_staff_id(full_name, username), reopened_by:staff!reopened_by_staff_id(full_name, username), photos:reclamation_photos(id, kind, created_at), notes:request_notes(id, body, created_at, edited_at, created_by:staff(full_name))";

type Result<T> = PromiseLike<{ data: T[] | null; error: { message: string } | null }>;

async function rows<T>(label: string, query: Result<T>): Promise<T[] | null> {
  try {
    const { data, error } = await query;
    if (error) throw error;
    return data ?? [];
  } catch (err) {
    console.error(`Failed to load ${label}:`, err);
    return null;
  }
}

export async function loadHotelData({
  rooms: withRooms = false,
  tickets: withTickets = false,
  departments = false,
  staff = false,
}: { rooms?: boolean; tickets?: boolean; departments?: boolean; staff?: boolean }) {
  const supabase = createClient(await cookies());

  const [rooms, tickets, departmentRows, staffRows] = await Promise.all([
    withRooms ? rows<HotelRoom>("rooms", supabase.from("rooms").select("*").order("room_number", { ascending: true })) : null,
    withTickets ? rows<Reclamation>("tickets", supabase.from("reclamations").select(TICKET_SELECT).order("id", { ascending: true }) as unknown as Result<Reclamation>) : null,
    departments ? rows<Department>("departments", supabase.from("departments").select("*").order("id", { ascending: true })) : null,
    staff ? rows<Staff>("staff", supabase.from("staff").select("*").order("id", { ascending: true })) : null,
  ]);

  const failed = [
    withRooms && rooms === null && "rooms",
    withTickets && tickets === null && "tickets",
    departments && departmentRows === null && "departments",
    staff && staffRows === null && "staff",
  ].filter(Boolean);
  if (failed.length) throw new Error(`Could not load ${failed.join(", ")} from the database.`);

  return {
    rooms: rooms ?? [],
    isLiveSupabase: Boolean(rooms?.length),
    reclamationsList: tickets ?? [],
    departmentsList: departmentRows ?? [],
    staffList: (staffRows ?? []).filter((s) => !s.approval_requested_at),
    awaitingStaff: (staffRows ?? []).filter((s) => s.approval_requested_at),
  };
}

export async function loadRoomDetail(number: string) {
  const supabase = createClient(await cookies());
  const { data: room, error } = await supabase.from("rooms").select("*").eq("room_number", number).maybeSingle();
  if (error) throw new Error(`Could not load room ${number}: ${error.message}`);
  if (!room) return null;
  const [tickets, movedFrom] = await Promise.all([
    rows<Reclamation>("room tickets", supabase.from("reclamations").select(TICKET_SELECT).eq("room_id", room.id).order("id", { ascending: true }) as unknown as Result<Reclamation>),
    room.is_occupied ? loadMoveInto(room.id) : null,
  ]);
  if (tickets === null) throw new Error(`Could not load the requests of room ${number}.`);
  return { room: room as HotelRoom, tickets, movedFrom };
}

export async function loadReviewRequests() {
  const supabase = createClient(await cookies());
  const { data, error } = await supabase.from("reclamations").select(TICKET_SELECT).eq("source", "review").order("created_at", { ascending: false }).limit(200);
  if (error) throw new Error(`Could not load the review requests: ${error.message}`);
  return data as unknown as Reclamation[];
}

export async function loadRequest(id: number) {
  const supabase = createClient(await cookies());
  const { data, error } = await supabase.from("reclamations").select(TICKET_SELECT).eq("id", id).maybeSingle();
  if (error) throw new Error(`Could not load request ${id}: ${error.message}`);
  return (data as Reclamation | null) ?? null;
}

export async function loadRequestDetail(rights: Rights, rawId: string) {
  const id = Number(rawId);
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const [ticket, data] = await Promise.all([loadRequest(id), loadHotelData({ staff: can(rights, "requests.edit") })]);
  if (ticket) return { ticket, staff: data.staffList, linked: await loadLinked(ticket) };
  return (await requestWasDeleted(id)) ? ({ gone: true } as const) : null;
}

async function loadLinked(ticket: Reclamation): Promise<LinkedRequest[]> {
  const linked = createClient(await cookies()).from("reclamations").select("id, department, category, other_problem, status, photos:reclamation_photos(id, kind, created_at)");
  const { data, error } = await (ticket.complaint_id ? linked.eq("id", ticket.complaint_id) : linked.eq("complaint_id", ticket.id)).order("id");
  if (error) throw new Error(`Could not load the requests linked to ${ticket.id}: ${error.message}`);
  return data as LinkedRequest[];
}

async function requestWasDeleted(id: number): Promise<boolean> {
  const { data, error } = await createAdminClient().from("activity_log").select("id").eq("action", "request.delete").eq("entity_id", String(id)).limit(1);
  if (error) console.error(`Could not check whether request ${id} was deleted:`, error);
  return Boolean(data?.length);
}
