import type { Metadata } from "next";
import { cookies } from "next/headers";
import { ActivityView, type ActivityRow } from "@/components/features/admin/ActivityView";
import type { ActivityLine } from "@/lib/activity";
import { activityDetail } from "@/lib/activity-text";
import { requireRoute } from "@/lib/server/session";
import { loadProblemCatalog, loadServices, orEmpty } from "@/lib/server/lists";
import { serviceCatalog } from "@/lib/lists";
import { isRole, ROLE_LABEL } from "@/lib/roles";
import { GUEST_SERVICES_PATH } from "@/lib/guest-services";
import { formatDay, isDate } from "@/lib/calendar";
import { FLOOR_REPORT_PATH } from "@/lib/floor-report";
import { LOST_ITEMS_PATH } from "@/lib/lost-items";
import { departmentLabel } from "@/lib/format";
import { createClient } from "@/utils/supabase/server";

export const metadata: Metadata = { title: "Journal d’activité" };

const LIMIT = 500;

function subject(line: ActivityLine, roomNumbers: Map<string, string>, staffNames: Map<string, string>): { text: string; href?: string } {
  const id = line.entity_id ?? "";
  const d = line.details ?? {};
  const named = (value: unknown) => (typeof value === "string" && value ? value : "");
  switch (line.entity) {
    case "request":
      return line.action === "request.delete" ? { text: id } : { text: id, href: `/requests/${id}` };
    case "room": {
      const number = roomNumbers.get(id) ?? named(d.room_number);
      return number ? { text: number, href: roomNumbers.has(id) ? `/rooms/${number}` : undefined } : { text: "supprimée" };
    }
    case "staff":
      return { text: staffNames.get(id) ?? (named(d.full_name) || "quelqu’un (fiche supprimée)") };
    case "service":
      return { text: named(d.name) || named(d.code) || `Service n° ${id}` };
    case "account":
      return { text: staffNames.get(id) ?? (named(d.username) || "quelqu’un (compte supprimé)") };
    case "list":
      return { text: named(d.label) || `Élément n° ${id}`, href: `/admin/config?tab=${line.action === "list.deadline" ? "deadlines" : d.list === "job" ? "jobs" : d.list === "block" ? "blocks" : d.list === "channel" ? "channels" : d.list === "guest_service" ? "guestservices" : "problems"}` };
    case "guest_service":
      return { text: named(d.room) || `n° ${id}`, href: GUEST_SERVICES_PATH };
    case "floor_report":
      return { text: isDate(d.day) ? formatDay(d.day) : `n° ${id}`, href: isDate(d.day) ? `${FLOOR_REPORT_PATH}?jour=${d.day}` : FLOOR_REPORT_PATH };
    case "lost_item":
      return { text: named(d.object) || `n° ${id}`, href: LOST_ITEMS_PATH };
    case "group":
      return { text: named(d.name) || `Groupe n° ${id}` };
    case "message":
      return { text: named(d.conversation) || "discussion privée" };
    case "report":
      return { text: Array.isArray(d.to_names) ? d.to_names.map(String).join(", ") : "", href: `/analytics?period=custom&from=${named(d.from)}&to=${named(d.to)}` };
    case "access":
      return { text: isRole(id) ? ROLE_LABEL[id] : id };
    default:
      return { text: id };
  }
}

export default async function ActivityPage() {
  await requireRoute("/admin/activity");
  const supabase = createClient(await cookies());
  const [log, rooms, staff, problems, serviceRows] = await Promise.all([
    supabase.from("activity_log").select("id, occurred_at, actor_staff_id, actor_name, on_behalf_of_staff_id, on_behalf_of_name, action, entity, entity_id, details").order("occurred_at", { ascending: false }).limit(LIMIT),
    supabase.from("rooms").select("id, room_number"),
    supabase.from("staff").select("id, full_name, username"),
    loadProblemCatalog(),
    orEmpty(loadServices()),
  ]);
  const services = serviceCatalog(serviceRows, departmentLabel);
  const failed = log.error ?? rooms.error ?? staff.error;
  if (failed) throw new Error(`Could not load the activity log: ${failed.message}`);

  const roomNumbers = new Map((rooms.data ?? []).map((r) => [String(r.id), r.room_number as string]));
  const staffNames = new Map((staff.data ?? []).map((s) => [String(s.id), s.full_name as string]));
  const usernames = new Map((staff.data ?? []).map((s) => [s.id as number, (s.username as string | null) ?? null]));
  const rows: ActivityRow[] = ((log.data ?? []) as ActivityLine[]).map((line) => ({
    id: line.id,
    occurred_at: line.occurred_at,
    actor_staff_id: line.actor_staff_id,
    actor_username: line.actor_staff_id === null ? null : usernames.get(line.actor_staff_id) ?? null,
    actor_name: line.actor_name,
    on_behalf_of_name: line.on_behalf_of_name,
    action: line.action,
    subject: subject(line, roomNumbers, staffNames),
    detail: activityDetail(line, problems, services.name),
  }));
  return <ActivityView rows={rows} />;
}
