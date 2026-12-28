"use server";

import { revalidatePath } from "next/cache";
import { formatDay } from "@/lib/calendar";
import { hotelWallTimeToISO } from "@/lib/datetime";
import { reminderProblem, type ReminderInput } from "@/lib/reminders";
import { db, failed, ok, refuse } from "@/lib/server/actions-kit";
import { notify } from "@/lib/server/notify";
import { deny, getOwnStaff } from "@/lib/server/session";

const fields = (input: ReminderInput) => ({
  title: input.title.trim(),
  note: input.note?.trim() || null,
  remind_at: hotelWallTimeToISO(input.at),
});

export async function addReminder(input: ReminderInput) {
  const denied = await deny("calendar.view");
  if (denied) return denied;
  const problem = reminderProblem(input);
  if (problem) return refuse(problem);
  const me = await getOwnStaff();
  if (!me) return refuse("Votre compte n’a pas de fiche d’employé.");
  const forSomeoneElse = typeof input.forStaffId === "number" && input.forStaffId !== me.id;
  if (forSomeoneElse && (await deny("reminders.assign"))) return refuse("Votre rôle ne permet pas de laisser un rappel à un collègue.");

  const supabase = await db();
  const { data, error } = await supabase
    .from("reminders")
    .insert({
      ...fields(input),
      ...(forSomeoneElse ? { staff_id: input.forStaffId } : {}),
      ...(input.eventId ? { event_id: input.eventId, occurrence_start: input.occurrenceStart ?? null } : {}),
    })
    .select("id")
    .single();
  if (error) return failed("add reminder", error);

  if (forSomeoneElse) {
    const day = input.at.slice(0, 10);
    await notify([input.forStaffId], {
      kind: "reminder.left",
      title: `${me.fullName} vous a laissé un rappel`,
      body: `${input.title.trim()} · le ${formatDay(day)} à ${input.at.slice(11, 16)}`,
      link: `/calendar?date=${day}`,
    });
  }
  revalidatePath("/calendar");
  return ok({ id: data.id as number });
}

export async function updateReminder(id: number, input: ReminderInput) {
  const denied = await deny("calendar.view");
  if (denied) return denied;
  const problem = reminderProblem(input);
  if (problem) return refuse(problem);
  const supabase = await db();
  const { data, error } = await supabase.from("reminders").update(fields(input)).eq("id", id).select("id");
  if (error) return error.code === "42501" ? refuse("Seul l’auteur d’un rappel peut le modifier.") : failed("update reminder", error);
  if (!data?.length) return refuse("Rappel introuvable.");
  revalidatePath("/calendar");
  return ok();
}

export async function setReminderDone(id: number, done: boolean) {
  const denied = await deny("calendar.view");
  if (denied) return denied;
  const supabase = await db();
  const { data, error } = await supabase.from("reminders").update({ done_at: done ? new Date().toISOString() : null }).eq("id", id).select("id");
  if (error) return failed("tick reminder", error);
  if (!data?.length) return refuse("Rappel introuvable.");
  revalidatePath("/calendar");
  return ok();
}

export async function deleteReminder(id: number) {
  const denied = await deny("calendar.view");
  if (denied) return denied;
  const supabase = await db();
  const { data, error } = await supabase.from("reminders").delete().eq("id", id).select("id");
  if (error) return failed("delete reminder", error);
  if (!data?.length) return refuse("Rappel introuvable.");
  revalidatePath("/calendar");
  return ok();
}
