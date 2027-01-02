"use client";

import { useRealtimeRefresh } from "@/hooks/useRealtimeRefresh";
import { useTableRefresh } from "@/hooks/useTableRefresh";

const TABLES = ["rooms", "reclamations", "request_notes", "reclamation_photos", "guest_services", "guest_service_photos", "floor_reports", "lost_items", "staff", "departments", "reminders", "calendar_events", "calendar_event_exceptions", "work_schedule", "shift_entries", "absences"] as const;

export function RealtimeRefresh({ enabled }: { enabled: boolean }) {
  useRealtimeRefresh("realtime-app", TABLES, enabled);
  return null;
}

export function ArrivalsRefresh({ enabled }: { enabled: boolean }) {
  useTableRefresh("guest_checkins", enabled);
  return null;
}
