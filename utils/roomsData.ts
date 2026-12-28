import type { ShiftType } from "@/lib/constants";

export interface HotelRoom {
  id: number;
  room_number: string;
  /** 0: ground floor; below 0: basements (lib/rooms.ts floorLabel). */
  floor: number;
  /** A block's code: an item of the list 'block' (« Listes »). */
  block: string;
  is_occupied: boolean;
  cleaning_status: "DIRTY" | "CLEANING" | "INSPECTING" | "CLEAN";
  /** Out of service since then, and why; both empty while it can be given to a client. */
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
  first_name: string;
  last_name: string;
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
  /** Sign-in (set from Comptes only): empty for an employee without an account. */
  user_id?: string | null;
  username?: string | null;
  app_role?: string | null;
  /** Chef de service: plans their service (set in Personnel, written by the server). */
  is_supervisor?: boolean;
  /** Added by a chef, waiting for HR: the account stays closed. */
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

/** What the page of a request shows of one linked to it. */
export type LinkedRequest = Pick<Reclamation, "id" | "department" | "category" | "other_problem" | "status">;

export interface Reclamation {
  id: number;
  /** Empty only for a guest review that does not say which room. */
  room_id: number | null;
  resident_id?: number | null;
  created_by_staff_id?: number | null;
  assigned_staff_id?: number | null;
  /** The employee who clicked « Prendre en charge » / « Résolue » (empty on older requests). */
  acknowledged_by_staff_id?: number | null;
  resolved_by_staff_id?: number | null;
  department: string;
  /** The problem's code (lib/problems.ts): an item of the hotel's list, or "Other". */
  category: string;
  /** What the problem is, in words, when it is « Autre » ("Other"); null otherwise. */
  other_problem?: string | null;
  description: string;
  priority: "EMERGENCY" | "HIGH" | "STANDARD";
  status: "OPEN" | "ACKNOWLEDGED" | "IN_PROGRESS" | "RESOLVED";
  is_confidential?: boolean;
  sla_deadline?: string;
  created_at?: string;
  acknowledged_at?: string;
  resolved_at?: string;
  /** What was done, written when it was marked resolved. */
  resolution_note?: string | null;
  /** The last time it was reopened (« Rouvrir »), and by whom. */
  reopened_at?: string | null;
  reopened_by_staff_id?: number | null;
  /** The réclamation an intervention answers. */
  complaint_id?: number | null;
  /** Noted from a guest review. */
  source?: "review" | null;
  room?: { room_number: string };
  resident?: { first_name: string; last_name: string };
  created_by?: { full_name: string; role: string; username?: string | null };
  assigned_to?: { full_name: string; role: string; username?: string | null };
  acknowledged_by?: { full_name: string; username?: string | null } | null;
  resolved_by?: { full_name: string; username?: string | null } | null;
  reopened_by?: { full_name: string; username?: string | null } | null;
}
