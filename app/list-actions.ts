"use server";

import { PROBLEM_COLUMNS, PROBLEM_LABEL_MAX, byPosition, codeFor, labelProblem, tidyLabel, type ProblemItem } from "@/lib/problems";
import { db, failed, ok, record, refuse, revalidateApp, type Db } from "@/lib/server/actions-kit";
import { deny } from "@/lib/server/session";

/**
 * The hotel's own lists (« Listes »): the problems a request can be about, per service;
 * the job titles (« Fonctions »); the blocks of the building (« Blocs »); and which
 * services receive requests. The IT manager
 * and the admin manage them (capability lists.manage; the database checks the same).
 * Items are archived, never deleted, and keep their code: old requests and employees
 * keep their label, and a renamed item is renamed everywhere.
 */

type List = "problem" | "job" | "block";
type Item = ProblemItem & { list: List };

const STEP = 10;
const NOUN: Record<List, { already: string; archived: string; fallback: string }> = {
  problem: { already: "Ce problème est déjà dans la liste.", archived: "Ce problème existe déjà, archivé : rétablissez-le.", fallback: "probleme" },
  job: { already: "Cette fonction est déjà dans la liste.", archived: "Cette fonction existe déjà, archivée : rétablissez-la.", fallback: "fonction" },
  block: { already: "Ce bloc est déjà dans la liste.", archived: "Ce bloc existe déjà, archivé : rétablissez-le.", fallback: "bloc" },
};

async function itemsOf(supabase: Db, list: List): Promise<Item[] | { error: { message: string } }> {
  const { data, error } = await supabase.from("list_items").select(`${PROBLEM_COLUMNS}, list`).eq("list", list);
  return error ? { error } : ((data ?? []) as Item[]);
}

/** The list an item belongs to, read from the item itself. */
async function listOfItem(supabase: Db, id: number): Promise<List | null> {
  const { data } = await supabase.from("list_items").select("list").eq("id", id).maybeSingle();
  return data?.list === "problem" || data?.list === "job" || data?.list === "block" ? data.list : null;
}

const sameLabel = (a: string, b: string) => tidyLabel(a).localeCompare(tidyLabel(b), "fr", { sensitivity: "base" }) === 0;

/** An item of the same group (a service's problems, or the jobs) already named so, or null. */
function clash(items: readonly Item[], department: string | null, label: string, except?: number): Item | null {
  return items.find((i) => i.id !== except && i.department === department && sameLabel(i.label, label)) ?? null;
}

/** Whether a service receives requests (only those have a problem list to add to). */
async function receivesRequests(supabase: Db, department: string) {
  const { data, error } = await supabase.from("departments").select("code").eq("code", department).eq("receives_requests", true).maybeSingle();
  if (error) console.error("Failed to check the service:", error);
  return Boolean(data);
}

/** Adds an item last in its group. Checks done by the caller: rights, words, service. */
async function insertItem(supabase: Db, list: List, department: string | null, words: string) {
  const items = await itemsOf(supabase, list);
  if ("error" in items) return failed(`read the list ${list}`, items.error);
  const existing = clash(items, department, words);
  if (existing) return refuse(existing.archived_at ? NOUN[list].archived : NOUN[list].already);

  const last = Math.max(0, ...items.filter((i) => i.department === department && !i.archived_at).map((i) => i.position));
  const code = codeFor(words, new Set(items.map((i) => i.code)), NOUN[list].fallback);
  const { data, error } = await supabase.from("list_items").insert({ list, department, code, label: words, position: last + STEP }).select(PROBLEM_COLUMNS).single();
  if (error) return failed(`add to the list ${list}`, error);
  return ok(data as ProblemItem);
}

/** Adds a problem to a service's list, last. */
export async function addProblem(department: string, label: string) {
  const denied = await deny("lists.manage");
  if (denied) return denied;
  const words = tidyLabel(label);
  const problem = labelProblem(words);
  if (problem) return refuse(problem);
  const supabase = await db();
  if (!(await receivesRequests(supabase, department))) return refuse("Ce service ne reçoit pas de demandes.");

  const added = await insertItem(supabase, "problem", department, words);
  if (!added.success) return added;
  await record("list.create", added.data.id, { list: "problem", department, code: added.data.code, label: words });
  revalidateApp();
  return added;
}

/** Adds a job title, last. */
export async function addJob(label: string) {
  const denied = await deny("lists.manage");
  if (denied) return denied;
  const words = tidyLabel(label);
  const problem = labelProblem(words);
  if (problem) return refuse(problem);

  const added = await insertItem(await db(), "job", null, words);
  if (!added.success) return added;
  await record("list.create", added.data.id, { list: "job", code: added.data.code, label: words });
  revalidateApp();
  return added;
}

/** Adds a block of the building, last. Rooms can then be put in it (« Parc des chambres »). */
export async function addBlock(label: string) {
  const denied = await deny("lists.manage");
  if (denied) return denied;
  const words = tidyLabel(label);
  const problem = labelProblem(words);
  if (problem) return refuse(problem);

  const added = await insertItem(await db(), "block", null, words);
  if (!added.success) return added;
  await record("list.create", added.data.id, { list: "block", code: added.data.code, label: words });
  revalidateApp();
  return added;
}

/** Renames an item: every request, employee or room that names it shows the new words. */
export async function renameListItem(id: number, label: string) {
  const denied = await deny("lists.manage");
  if (denied) return denied;
  const words = tidyLabel(label);
  const problem = labelProblem(words);
  if (problem) return refuse(problem);

  const supabase = await db();
  const list = await listOfItem(supabase, id);
  if (!list) return refuse("Élément introuvable.");
  const items = await itemsOf(supabase, list);
  if ("error" in items) return failed(`read the list ${list}`, items.error);
  const item = items.find((i) => i.id === id);
  if (!item) return refuse("Élément introuvable.");
  if (item.label === words) return ok();
  if (clash(items, item.department, words, id)) return refuse(NOUN[list].already);

  const { error } = await supabase.from("list_items").update({ label: words }).eq("id", id);
  if (error) return failed(`rename an item of ${list}`, error);
  await record("list.rename", id, { list, department: item.department, code: item.code, label: words, previous_label: item.label });
  revalidateApp();
  return ok();
}

/** Moves an item one place up or down in its group (the order of the form). */
export async function moveListItem(id: number, direction: "up" | "down") {
  const denied = await deny("lists.manage");
  if (denied) return denied;
  const supabase = await db();
  const list = await listOfItem(supabase, id);
  if (!list) return refuse("Élément introuvable.");
  const items = await itemsOf(supabase, list);
  if ("error" in items) return failed(`read the list ${list}`, items.error);
  const item = items.find((i) => i.id === id);
  if (!item || item.archived_at) return refuse("Élément introuvable.");

  const group = items.filter((i) => i.department === item.department && !i.archived_at).sort(byPosition);
  const from = group.findIndex((i) => i.id === id);
  const to = direction === "up" ? from - 1 : from + 1;
  if (to < 0 || to >= group.length) return ok();
  [group[from], group[to]] = [group[to], group[from]];

  // positions 10, 20, 30…: only the items whose place changed are written
  const changed = group.map((i, n) => ({ id: i.id, position: (n + 1) * STEP, before: i.position })).filter((i) => i.position !== i.before);
  for (const c of changed) {
    const { error } = await supabase.from("list_items").update({ position: c.position }).eq("id", c.id);
    if (error) return failed(`reorder the list ${list}`, error);
  }
  await record("list.move", id, { list, department: item.department, code: item.code, label: item.label, direction });
  revalidateApp();
  return ok();
}

/** Archives an item (no longer offered; what already names it keeps it) or puts it back, last. */
export async function setListItemArchived(id: number, archived: boolean) {
  const denied = await deny("lists.manage");
  if (denied) return denied;
  const supabase = await db();
  const list = await listOfItem(supabase, id);
  if (!list) return refuse("Élément introuvable.");
  const items = await itemsOf(supabase, list);
  if ("error" in items) return failed(`read the list ${list}`, items.error);
  const item = items.find((i) => i.id === id);
  if (!item) return refuse("Élément introuvable.");
  if (Boolean(item.archived_at) === archived) return ok();
  if (archived && list === "job" && items.filter((i) => !i.archived_at).length === 1) return refuse("Il faut au moins une fonction.");
  if (archived && list === "block" && items.filter((i) => !i.archived_at).length === 1) return refuse("Il faut au moins un bloc.");

  const last = Math.max(0, ...items.filter((i) => i.department === item.department && !i.archived_at).map((i) => i.position));
  const change = archived ? { archived_at: new Date().toISOString() } : { archived_at: null, position: last + STEP };
  const { error } = await supabase.from("list_items").update(change).eq("id", id);
  if (error) return failed(archived ? `archive an item of ${list}` : `restore an item of ${list}`, error);
  await record(archived ? "list.archive" : "list.restore", id, { list, department: item.department, code: item.code, label: item.label });
  revalidateApp();
  return ok();
}

/**
 * Whether a service receives requests: offered in the request forms, with a problem
 * list here. Its requests stay as they are when it is switched off. At least one
 * service keeps receiving them.
 */
export async function setServiceReceivesRequests(code: string, receives: boolean) {
  const denied = await deny("lists.manage");
  if (denied) return denied;
  const supabase = await db();
  const { data: services, error: readError } = await supabase.from("departments").select("id, code, name, receives_requests");
  if (readError) return failed("read the services", readError);
  const service = services?.find((s) => s.code === code);
  if (!service) return refuse("Service introuvable.");
  if (service.receives_requests === receives) return ok();
  if (!receives && !services.some((s) => s.code !== code && s.receives_requests)) return refuse("Au moins un service doit recevoir les demandes.");

  const { data: found, error } = await supabase.rpc("set_department_receives_requests", { p_code: code, p_receives: receives });
  if (error) return failed("switch a service's requests", error);
  if (!found) return refuse("Service introuvable.");
  await record("service.requests", service.id, { code, name: service.name, receives_requests: receives });
  revalidateApp();
  return ok();
}

/**
 * Adds an « Autre » that keeps coming back to a service's problem list (or uses the
 * item already named so) and, when asked, moves onto it the requests whose « Autre »
 * words are one of `names` (exactly as stored). The words cleared from those requests
 * are kept in the activity log.
 */
export async function adoptOtherProblem(input: { department: string; label: string; names: string[]; move: boolean }) {
  const denied = await deny("lists.manage");
  if (denied) return denied;
  const words = tidyLabel(input.label);
  const problem = labelProblem(words);
  if (problem) return refuse(problem);
  const names = [...new Set(input.names.filter((n) => typeof n === "string" && n.length <= PROBLEM_LABEL_MAX))].slice(0, 50);
  if (input.move && !names.length) return refuse("Choisissez au moins un nom à déplacer.");

  const supabase = await db();
  if (!(await receivesRequests(supabase, input.department))) return refuse("Ce service ne reçoit pas de demandes.");
  const items = await itemsOf(supabase, "problem");
  if ("error" in items) return failed("read the list problem", items.error);
  const same = clash(items, input.department, words);
  if (same?.archived_at) return refuse(NOUN.problem.archived);

  let item: ProblemItem;
  if (same) item = same;
  else {
    const added = await insertItem(supabase, "problem", input.department, words);
    if (!added.success) return added;
    item = added.data;
  }

  let moved = 0;
  if (input.move) {
    const { data, error } = await supabase.rpc("move_other_problems", { p_item_id: item.id, p_names: names });
    if (error) return failed("move « Autre » requests onto the list", error);
    moved = typeof data === "number" ? data : 0;
  }
  await record("list.adopt", item.id, { list: "problem", department: input.department, code: item.code, label: item.label, names: input.move ? names : [], moved, added: !same });
  revalidateApp();
  return ok({ item, moved });
}
