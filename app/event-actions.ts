"use server";

import { revalidatePath } from "next/cache";
import { formatDay } from "@/lib/calendar";
import { canWriteLayer, eventInstants, eventProblem, eventRights, type EventInput } from "@/lib/events";
import { db, failed, ok, record, refuse } from "@/lib/server/actions-kit";
import { notify } from "@/lib/server/notify";
import { deny, getOwnStaff, getSession } from "@/lib/server/session";

/**
 * Shared events of the calendar (/calendar): on the hotel layer or a service's. Saved
 * through calendar_event_save (the event, its people and its alerts in one
 * transaction, under the caller's row rules); the database refuses whoever may not
 * write that layer, as eventRights says here first.
 */

const NOT_YOURS = "Votre rôle ne permet pas d’ajouter un événement ici.";

async function save(id: number | null, input: EventInput) {
  const denied = await deny("calendar.view");
  if (denied) return denied;
  const problem = eventProblem(input);
  if (problem) return refuse(problem);
  const [session, me] = await Promise.all([getSession(), getOwnStaff()]);
  if (!session || !me) return refuse("Votre compte n’a pas de fiche d’employé.");
  const department = input.layer === "service" ? (input.department ?? null) : null;
  if (!canWriteLayer(eventRights(session.role, me), input.layer, department)) return refuse(NOT_YOURS);

  const people = [...new Set(input.people)];
  const { starts_at, ends_at } = eventInstants(input);
  const supabase = await db();
  const { data, error } = await supabase
    .rpc("calendar_event_save", {
      p_id: id,
      p_layer: input.layer,
      p_department: department,
      p_title: input.title,
      p_note: input.note ?? null,
      p_starts: starts_at,
      p_ends: ends_at,
      p_all_day: input.allDay,
      p_people: people,
      p_alerts: [...new Set(input.alerts)],
    })
    .single<{ event_id: number; added: number[] }>();
  if (error) {
    if (error.code === "42501") return refuse(id ? "Vous ne pouvez pas modifier cet événement." : NOT_YOURS);
    // the service was archived meanwhile (trigger calendar_events_guard)
    if (error.code === "23514" && error.message.startsWith("Ce service")) return refuse(error.message);
    return failed(id ? "update event" : "add event", error);
  }

  const day = input.start.slice(0, 10);
  const title = input.title.trim();
  const invited = (data.added ?? []).filter((staffId) => staffId !== me.id);
  if (invited.length) {
    await notify(invited, {
      kind: "event.invited",
      title: `${me.fullName} vous a ajouté à « ${title} »`,
      body: `Le ${formatDay(day)}${input.allDay ? "" : ` à ${input.start.slice(11, 16)}`}`,
      link: `/calendar?date=${day}&event=${data.event_id}`,
    });
  }
  await record(id ? "event.edit" : "event.create", data.event_id, { title, layer: input.layer, department, day });
  revalidatePath("/calendar");
  return ok({ id: data.event_id });
}

export async function addEvent(input: EventInput) {
  return save(null, input);
}

export async function updateEvent(id: number, input: EventInput) {
  return save(id, input);
}

/** Removes an event, its people and its alerts: whoever may write its layer. */
export async function deleteEvent(id: number) {
  const denied = await deny("calendar.view");
  if (denied) return denied;
  const supabase = await db();
  const { data, error } = await supabase.from("calendar_events").delete().eq("id", id).select("id, title, layer, department, starts_at");
  if (error) return failed("delete event", error);
  if (!data?.length) return refuse("Événement introuvable, ou vous ne pouvez pas le supprimer.");
  const gone = data[0] as { title: string; layer: string; department: string | null };
  await record("event.delete", id, { title: gone.title, layer: gone.layer, department: gone.department });
  revalidatePath("/calendar");
  return ok();
}
