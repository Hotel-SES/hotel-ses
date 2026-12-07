"use server";

import { revalidatePath } from "next/cache";
import { formatDay } from "@/lib/calendar";
import { canCreateOn, canEdit, cleanRecurrence, eventInstants, eventProblem, eventRights, type EventInput, type EventLayer, type EventScope } from "@/lib/events";
import { db, failed, ok, record, refuse } from "@/lib/server/actions-kit";
import { createAdminClient } from "@/utils/supabase/admin";
import { notify } from "@/lib/server/notify";
import { deny, getOwnStaff, getSession } from "@/lib/server/session";

/**
 * Shared events of the calendar (/calendar): on the hotel layer, a service's, or
 * marketing. Saved through calendar_event_save (the event, its people and its rappels
 * in one transaction, under the caller's row rules); the database refuses whoever may
 * not, as eventRights says here first. On a recurring event, `scope` says whether one
 * occurrence (`occurrence`, its start, ISO) or the whole series changes.
 */

const NOT_YOURS = "Votre rôle ne permet pas d’ajouter un événement ici.";
const NOT_EDITABLE = "Vous ne pouvez pas modifier cet événement.";

interface Target {
  id: number;
  scope: EventScope;
  /** The occurrence's start (ISO), for scope "one". */
  occurrence?: string | null;
}

type Stored = { layer: EventLayer; department: string | null; created_by_staff_id: number | null; recurrence: unknown; title: string };

/** The event as stored, read under the row rules: null when it is gone or not seen. */
async function stored(supabase: Awaited<ReturnType<typeof db>>, id: number): Promise<Stored | null> {
  const { data } = await supabase.from("calendar_events").select("layer, department, created_by_staff_id, recurrence, title").eq("id", id).maybeSingle();
  return (data as Stored | null) ?? null;
}

/**
 * Everyone with an account in these services, in the event's hotel: told that their
 * service was added. Read with the secret key, like notify(): a chef may not read
 * another service's staff, and only ids leave this function.
 */
async function membersOf(eventId: number, departments: readonly string[]): Promise<number[]> {
  if (!departments.length) return [];
  const admin = createAdminClient();
  const { data: event } = await admin.from("calendar_events").select("hotel_id").eq("id", eventId).maybeSingle();
  if (!event) return [];
  const { data, error } = await admin.from("staff").select("id").eq("hotel_id", event.hotel_id).in("department", [...departments]).not("user_id", "is", null);
  if (error) console.error("Failed to read the services' members:", error);
  return (data ?? []).map((s) => s.id);
}

async function save(target: Target | null, input: EventInput) {
  const denied = await deny("calendar.view");
  if (denied) return denied;
  const problem = eventProblem(input);
  if (problem) return refuse(problem);
  const [session, me] = await Promise.all([getSession(), getOwnStaff()]);
  if (!session || !me) return refuse("Votre compte n’a pas de fiche d’employé.");
  const rights = eventRights(session.rights, me);
  const department = input.layer === "service" ? (input.department ?? null) : null;
  if (!canCreateOn(rights, input.layer, department)) return refuse(target ? NOT_EDITABLE : NOT_YOURS);

  const supabase = await db();
  let scope: EventScope = "series";
  if (target) {
    const before = await stored(supabase, target.id);
    if (!before || !canEdit(rights, before)) return refuse(NOT_EDITABLE);
    // « cet événement » only means something on a series
    scope = target.scope === "one" && before.recurrence ? "one" : "series";
    if (scope === "one" && !target.occurrence) return refuse("Choisissez l’occurrence à modifier.");
  }

  const people = [...new Set(input.people)];
  const departments = [...new Set(input.departments)];
  const marketing = input.layer === "marketing";
  const { starts_at, ends_at } = eventInstants(input);
  const { data, error } = await supabase
    .rpc("calendar_event_save", {
      p_id: target?.id ?? null,
      p_layer: input.layer,
      p_department: department,
      p_title: input.title,
      p_note: input.note ?? null,
      p_starts: starts_at,
      p_ends: ends_at,
      p_all_day: input.allDay,
      // one occurrence of a series does not repeat on its own
      p_recurrence: scope === "one" ? null : cleanRecurrence(input.recurrence),
      p_people: people,
      p_departments: departments,
      p_rappels: [...new Set(input.rappels)],
      p_status: marketing ? (input.status ?? null) : null,
      p_channel: marketing ? (input.channel ?? null) : null,
      p_scope: scope,
      p_occurrence: scope === "one" ? (target?.occurrence ?? null) : null,
    })
    .single<{ event_id: number; added: number[]; added_departments: string[] }>();
  if (error) {
    if (error.code === "42501") return refuse(target ? NOT_EDITABLE : NOT_YOURS);
    // the service or channel was archived meanwhile, the occurrence is gone (calendar_events_guard, calendar_event_save)
    if (error.code === "23514" && /^(Ce service|Ce canal|Cette occurrence|Cette série)/.test(error.message)) return refuse(error.message);
    return failed(target ? "update event" : "add event", error);
  }

  const day = input.start.slice(0, 10);
  const title = input.title.trim();
  // named people first; members of an added service are told it was their service
  const named = (data.added ?? []).filter((staffId) => staffId !== me.id);
  const members = (await membersOf(data.event_id, data.added_departments ?? [])).filter((staffId) => staffId !== me.id && !named.includes(staffId));
  const when = {
    body: `Le ${formatDay(day)}${input.allDay ? "" : ` à ${input.start.slice(11, 16)}`}`,
    link: `/calendar?date=${day}&event=${data.event_id}`,
  };
  if (named.length) await notify(named, { kind: "event.invited", title: `${me.fullName} vous a ajouté à « ${title} »`, ...when });
  if (members.length) await notify(members, { kind: "event.invited", title: `${me.fullName} a ajouté votre service à « ${title} »`, ...when });
  await record(target ? "event.edit" : "event.create", data.event_id, {
    title,
    layer: input.layer,
    department,
    ...(departments.length ? { departments } : {}),
    day,
    ...(input.recurrence && scope === "series" ? { repeats: input.recurrence.freq } : {}),
    ...(scope === "one" ? { scope, series: target?.id } : {}),
  });
  revalidatePath("/calendar");
  return ok({ id: data.event_id });
}

export async function addEvent(input: EventInput) {
  return save(null, input);
}

export async function updateEvent(target: Target, input: EventInput) {
  return save(target, input);
}

/**
 * Removes an event (its people, rappels and changed occurrences go with it), or on a
 * series one occurrence only (an exception). Direction, or the chef who created it.
 */
export async function deleteEvent(target: Target) {
  const denied = await deny("calendar.view");
  if (denied) return denied;
  const [session, me] = await Promise.all([getSession(), getOwnStaff()]);
  if (!session) return refuse("Session expirée.");
  const supabase = await db();
  const before = await stored(supabase, target.id);
  if (!before || !canEdit(eventRights(session.rights, me), before)) return refuse("Événement introuvable, ou vous ne pouvez pas le supprimer.");

  if (target.scope === "one" && before.recurrence) {
    if (!target.occurrence || Number.isNaN(Date.parse(target.occurrence))) return refuse("Choisissez l’occurrence à supprimer.");
    const { error } = await supabase.from("calendar_event_exceptions").insert({ event_id: target.id, occurrence_start: new Date(target.occurrence).toISOString() });
    // already removed: nothing more to do
    if (error && error.code !== "23505") return failed("delete an occurrence", error);
    await record("event.delete", target.id, { title: before.title, layer: before.layer, department: before.department, scope: "one", day: target.occurrence.slice(0, 10) });
  } else {
    const { data, error } = await supabase.from("calendar_events").delete().eq("id", target.id).select("id");
    if (error) return failed("delete event", error);
    if (!data?.length) return refuse("Événement introuvable, ou vous ne pouvez pas le supprimer.");
    await record("event.delete", target.id, { title: before.title, layer: before.layer, department: before.department });
  }
  revalidatePath("/calendar");
  return ok();
}
