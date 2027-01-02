import type { RequestNote } from "@/lib/notes";
import type { RequestPhotoMark } from "@/lib/photos";
import type { RoomType } from "@/lib/room-types";
import type { ShiftType } from "@/lib/constants";

export interface HotelRoom {
  id: number;
  room_number: string;
  floor: number;
  block: string;
  room_type?: RoomType | null;
  is_occupied: boolean;
  cleaning_status: "DIRTY" | "CLEANING" | "INSPECTING" | "CLEAN";
  out_of_service_at?: string | null;
  out_of_service_reason?: string | null;
  qr_code_hash?: string;
  adult_count?: number;
  child_count?: number;
  created_at?: string;
}

export interface Resident {
  id: number;
  room_id: number;
  first_name: string | null;
  last_name: string | null;
  phone_number?: string;
  check_in_date: string;
  check_out_date?: string;
  status: "ACTIVE" | "CHECKED_OUT";
  created_at?: string;
  room?: { room_number: string };
}

export interface Staff {
  id: number;
  full_name: string;
  role: string;
  department: string;
  phone_number?: string;
  shift_status: "ON_SHIFT" | "OFF_SHIFT" | "ON_BREAK";
  skill_tags: string[];
  is_present: boolean;
  last_clock_in?: string;
  last_seen_at?: string;
  created_at?: string;
  user_id?: string | null;
  username?: string | null;
  app_role?: string | null;
  is_supervisor?: boolean;
  approval_requested_at?: string | null;
}

export interface Department {
  id: number;
  code: string;
  name: string;
  icon: string;
  description?: string;
  head_of_department?: string;
  created_at?: string;
  updated_at?: string;
}

export type LinkedRequest = Pick<Reclamation, "id" | "department" | "category" | "other_problem" | "status" | "photos">;

export interface Reclamation {
  id: number;
  room_id: number | null;
  resident_id?: number | null;
  created_by_staff_id?: number | null;
  assigned_staff_id?: number | null;
  acknowledged_by_staff_id?: number | null;
  resolved_by_staff_id?: number | null;
  department: string;
  category: string;
  other_problem?: string | null;
  description: string;
  priority: "EMERGENCY" | "HIGH" | "STANDARD";
  status: "OPEN" | "ACKNOWLEDGED" | "IN_PROGRESS" | "RESOLVED";
  is_confidential?: boolean;
  sla_deadline?: string;
  created_at?: string;
  acknowledged_at?: string;
  resolved_at?: string;
  resolution_note?: string | null;
  reopened_at?: string | null;
  reopened_by_staff_id?: number | null;
  complaint_id?: number | null;
  source?: "review" | null;
  room?: { room_number: string };
  resident?: { first_name: string | null; last_name: string | null };
  created_by?: { full_name: string; role: string; username?: string | null };
  assigned_to?: { full_name: string; role: string; username?: string | null };
  acknowledged_by?: { full_name: string; username?: string | null } | null;
  resolved_by?: { full_name: string; username?: string | null } | null;
  reopened_by?: { full_name: string; username?: string | null } | null;
  photos?: RequestPhotoMark[];
  notes?: RequestNote[];
}
