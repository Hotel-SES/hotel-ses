"use server";

import { revalidatePath } from "next/cache";
import { formatDay } from "@/lib/calendar";
import { canCreateOn, canEdit, cleanRecurrence, eventInstants, eventProblem, eventRights, type CalendarEvent, type EventInput, type EventLayer, type EventScope } from "@/lib/events";
import { db, failed, ok, record, refuse, type Db } from "@/lib/server/actions-kit";
import { clash, stale } from "@/lib/server/clash";
import { createAdminClient } from "@/utils/supabase/admin";
import { notify } from "@/lib/server/notify";
import { deny, getOwnStaff, getSession } from "@/lib/server/session";

/**
 * Shared events of the calendar (/calendar): on the hotel layer, a service's, or
 * marketing. Saved through calendar_event_save (the event, its people and its rappels
 * in one transaction, under the caller's row rules); the database refuses whoever may
 * not, as eventRights says here first. On a recurring event, `scope` says whether one
 * occurrence (`occurrence`, its start, ISO) or the whole series changes. A change or
 * delete applies only to the event as the screen showed it (EventSeen, below).
 */

const NOT_YOURS = "Votre rôle ne permet pas d’ajouter un événement ici.";
const NOT_EDITABLE = "Vous ne pouvez pas modifier cet événement.";

interface Target {
  id: number;
  scope: EventScope;
  /** The occurrence's start (ISO), for scope "one". */
  occurrence?: string | null;
}

/**
 * What the screen showed of the event, column by column (the event's own instants, not
 * the occurrence's), and its people, services and rappels: all that the editor rewrites.
 * A change or delete sends it; the database applies it only if the event still holds
 * exactly that (calendar_event_as_seen, migration 20261208110000), else nothing is
 * written and the screen gets the latest version (lib/server/clash.ts). Why every field:
 * a save writes them all, so any of them changed since would be silently overwritten.
 */
export type EventSeen = {
  layer: CalendarEvent["layer"];
  department: string | null;
  title: string;
  note: string | null;
  starts_at: string;
  ends_at: string;
  all_day: boolean;
  recurrence: unknown;
  status: string | null;
  channel: string | null;
  people: number[];
  departments: string[];
  rappels: number[];
};

/** Checks an EventSeen sent by a client (shape only; the database compares the values). */
function isEventSeen(v: unknown): v is EventSeen {
  if (typeof v !== "object" || v === null) return false;
  const s = v as Record<string, unknown>;
  const text = (x: unknown) => typeof x === "string";
  const textOrNull = (x: unknown) => x === null || text(x);
  const ids = (x: unknown) => Array.isArray(x) && x.every((n) => Number.isSafeInteger(n));
  return (
    text(s.layer) &&
    textOrNull(s.department) &&
    text(s.title) &&
    textOrNull(s.note) &&
    text(s.starts_at) &&
    !Number.isNaN(Date.parse(s.starts_at as string)) &&
    text(s.ends_at) &&
    !Number.isNaN(Date.parse(s.ends_at as string)) &&
    typeof s.all_day === "boolean" &&
    (s.recurrence === null || (typeof s.recurrence === "object" && !Array.isArray(s.recurrence))) &&
    textOrNull(s.status) &&
    textOrNull(s.channel) &&
    ids(s.people) &&
    Array.isArray(s.departments) &&
    s.departments.every(text) &&
    ids(s.rappels) &&
    Object.keys(s).length === 13
  );
}

const SAVED_NOTHING = "Rien n’a été enregistré";

/**
 * Why a change or delete of an event touched nothing: on a series, the occurrence was
 * deleted or changed on its own since; otherwise the event was deleted or changed.
 */
async function eventClash(supabase: Db, id: number, occurrence?: string | null) {
  if (occurrence) {
    const at = new Date(occurrence).toISOString();
    const { data: skipped } = await supabase.from("calendar_event_exceptions").select("event_id").eq("event_id", id).eq("occurrence_start", at).limit(1);
    if (skipped?.length) {
      // a changed occurrence is a detached event in place of the one skipped
      const { data: moved } = await supabase.from("calendar_events").select("id").eq("series_id", id).eq("original_start", at).limit(1);
      return moved?.length
        ? stale(`Cette occurrence a été modifiée entre-temps. ${SAVED_NOTHING} : voici sa version à jour.`)
        : stale(`Cette occurrence a été supprimée entre-temps. ${SAVED_NOTHING}.`);
    }
  }
  return clash(supabase, "calendar_events", { id }, "Cet événement");
}

type Stored = { layer: EventLayer; department: string | null; created_by_staff_id: number | null; recurrence: unknown; title: string };

/** The event as stored, read under the row rules: null when it is gone or not seen. */
async function stored(supabase: Db, id: number): Promise<Stored | null> {
  const { data } = await supabase.from("calendar_events").select("layer, department, created_by_staff_id, recurrence, title").eq("id", id).maybeSingle();
  return (data as Stored | null) ?? null;
}

/**
 * Everyone with an account in these services, in the event's hotel: told that their
 * service was added. Read with the secret key, like notify(): a chef may not read
 * another service's staff, and only ids leave this function.
 */
/** The people of each added service (with an account), by the service's name. */
async function membersOf(eventId: number, departments: readonly string[]): Promise<{ service: string; ids: number[] }[]> {
  if (!departments.length) return [];
  const admin = createAdminClient();
  const { data: event } = await admin.from("calendar_events").select("hotel_id").eq("id", eventId).maybeSingle();
  if (!event) return [];
  const [staff, services] = await Promise.all([
    admin.from("staff").select("id, department").eq("hotel_id", event.hotel_id).in("department", [...departments]).not("user_id", "is", null),
    admin.from("departments").select("code, name").eq("hotel_id", event.hotel_id).in("code", [...departments]),
  ]);
  if (staff.error || services.error) console.error("Failed to read the services' members:", staff.error ?? services.error);
  const name = new Map((services.data ?? []).map((d) => [d.code, d.name]));
  return departments.map((code) => ({ service: name.get(code) ?? code, ids: (staff.data ?? []).filter((s) => s.department === code).map((s) => s.id) }));
}

async function save(target: Target | null, input: EventInput, seen: EventSeen | null) {
  const denied = await deny("calendar.view");
  if (denied) return denied;
  const problem = eventProblem(input);
  if (problem) return refuse(problem);
  if (target && !isEventSeen(seen)) return refuse("Événement non valide.");
  const [session, me] = await Promise.all([getSession(), getOwnStaff()]);
  if (!session || !me) return refuse("Votre compte n’a pas de fiche d’employé.");
  const rights = eventRights(session.rights, me);
  const department = input.layer === "service" ? (input.department ?? null) : null;
  if (!canCreateOn(rights, input.layer, department)) return refuse(target ? NOT_EDITABLE : NOT_YOURS);

  const supabase = await db();
  let scope: EventScope = "series";
  if (target) {
    const before = await stored(supabase, target.id);
    if (!before) return eventClash(supabase, target.id);
    if (!canEdit(rights, before)) return refuse(NOT_EDITABLE);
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
      // a change applies only to the event as it was seen; no row back when it is not so any more
      p_seen: target ? seen : null,
    })
    .maybeSingle<{ event_id: number; added: number[]; added_departments: string[] }>();
  if (error) {
    if (error.code === "42501") return refuse(target ? NOT_EDITABLE : NOT_YOURS);
    // the service or channel was archived meanwhile, the occurrence is gone (calendar_events_guard, calendar_event_save)
    if (error.code === "23514" && /^(Ce service|Ce canal|Cette occurrence|Cette série)/.test(error.message)) return refuse(error.message);
    return failed(target ? "update event" : "add event", error);
  }
  if (!data) return target ? eventClash(supabase, target.id, scope === "one" ? target.occurrence : null) : failed("add event", { message: "no row returned" });

  const day = input.start.slice(0, 10);
  const title = input.title.trim();
  // named people first; the people of an added service are told which service brought them in
  const named = (data.added ?? []).filter((staffId) => staffId !== me.id);
  const when = {
    body: `Calendrier · le ${formatDay(day)}${input.allDay ? "" : ` à ${input.start.slice(11, 16)}`}`,
    link: `/calendar?date=${day}&event=${data.event_id}`,
  };
  if (named.length) await notify(named, { kind: "event.invited", title: `${me.fullName} vous invite à l’événement « ${title} »`, ...when });
  for (const { service, ids } of await membersOf(data.event_id, data.added_departments ?? [])) {
    const members = ids.filter((staffId) => staffId !== me.id && !named.includes(staffId));
    if (members.length) await notify(members, { kind: "event.invited", title: `${me.fullName} invite le service ${service} à l’événement « ${title} »`, ...when });
  }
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
  revalidatePath("/marketing/calendar");
  return ok({ id: data.event_id });
}

export async function addEvent(input: EventInput) {
  return save(null, input, null);
}

/** `seen`: the event as the editor loaded it; refused (`stale`) if it changed since. */
export async function updateEvent(target: Target, input: EventInput, seen: EventSeen) {
  return save(target, input, seen);
}

/**
 * Removes an event (its people, rappels and changed occurrences go with it), or on a
 * series one occurrence only (an exception). Direction, or the chef who created it.
 * `seen`: the event as on screen; one changed since, or an occurrence already deleted or
 * changed on its own, is kept and the refusal says so (calendar_event_delete).
 */
export async function deleteEvent(target: Target, seen: EventSeen) {
  const denied = await deny("calendar.view");
  if (denied) return denied;
  if (!isEventSeen(seen)) return refuse("Événement non valide.");
  const [session, me] = await Promise.all([getSession(), getOwnStaff()]);
  if (!session) return refuse("Session expirée.");
  const supabase = await db();
  const before = await stored(supabase, target.id);
  if (!before) return eventClash(supabase, target.id);
  if (!canEdit(eventRights(session.rights, me), before)) return refuse("Vous ne pouvez pas supprimer cet événement.");

  // « cette occurrence » only means something on a series
  const occurrence = target.scope === "one" && before.recurrence ? (target.occurrence ?? "") : null;
  if (occurrence !== null && Number.isNaN(Date.parse(occurrence))) return refuse("Choisissez l’occurrence à supprimer.");
  // the check and the delete (or the exception) in one call, under the event's lock
  const { data: deleted, error } = await supabase.rpc("calendar_event_delete", {
    p_id: target.id,
    p_seen: seen,
    p_occurrence: occurrence === null ? null : new Date(occurrence).toISOString(),
  });
  if (error) return failed(occurrence === null ? "delete event" : "delete an occurrence", error);
  if (!deleted) return eventClash(supabase, target.id, occurrence);
  await record("event.delete", target.id, { title: before.title, layer: before.layer, department: before.department, ...(occurrence === null ? {} : { scope: "one", day: occurrence.slice(0, 10) }) });
  revalidatePath("/calendar");
  revalidatePath("/marketing/calendar");
  return ok();
}
