"use server";

import { DISPATCH_DEPARTMENTS } from "@/lib/constants";
import { PROBLEM_COLUMNS, byPosition, codeFor, labelProblem, tidyLabel, type ProblemItem } from "@/lib/problems";
import { db, failed, ok, record, refuse, revalidateApp, type Db } from "@/lib/server/actions-kit";
import { deny } from "@/lib/server/session";

/**
 * The hotel's own lists (« Listes »): today the problems a request can be about, per
 * service. The IT manager and the admin manage them (capability lists.manage; the
 * database checks the same). Items are archived, never deleted, and keep their code:
 * old requests keep their label, and a renamed item is renamed everywhere.
 */

const SERVICES = new Set<string>(DISPATCH_DEPARTMENTS.map((d) => d.value));
const STEP = 10;

async function problemsOf(supabase: Db): Promise<ProblemItem[] | { error: { message: string } }> {
  const { data, error } = await supabase.from("list_items").select(PROBLEM_COLUMNS).eq("list", "problem");
  return error ? { error } : ((data ?? []) as ProblemItem[]);
}

const sameLabel = (a: string, b: string) => tidyLabel(a).localeCompare(tidyLabel(b), "fr", { sensitivity: "base" }) === 0;

/** A label already used by another item of the same service, or null. */
function clash(items: readonly ProblemItem[], department: string | null, label: string, except?: number): ProblemItem | null {
  return items.find((i) => i.id !== except && i.department === department && sameLabel(i.label, label)) ?? null;
}

/** Adds a problem to a service's list, last. */
export async function addProblem(department: string, label: string) {
  const denied = await deny("lists.manage");
  if (denied) return denied;
  if (!SERVICES.has(department)) return refuse("Service inconnu.");
  const words = tidyLabel(label);
  const problem = labelProblem(words);
  if (problem) return refuse(problem);

  const supabase = await db();
  const items = await problemsOf(supabase);
  if ("error" in items) return failed("read the problem list", items.error);
  const existing = clash(items, department, words);
  if (existing) return refuse(existing.archived_at ? "Ce problème existe déjà, archivé : rétablissez-le." : "Ce problème est déjà dans la liste.");

  const last = Math.max(0, ...items.filter((i) => i.department === department && !i.archived_at).map((i) => i.position));
  const code = codeFor(words, new Set(items.map((i) => i.code)));
  const { data, error } = await supabase.from("list_items").insert({ list: "problem", department, code, label: words, position: last + STEP }).select(PROBLEM_COLUMNS).single();
  if (error) return failed("add a problem", error);
  await record("list.create", data.id, { list: "problem", department, code, label: words });
  revalidateApp();
  return ok(data as ProblemItem);
}

/** Renames a problem: every request that names it shows the new words. */
export async function renameProblem(id: number, label: string) {
  const denied = await deny("lists.manage");
  if (denied) return denied;
  const words = tidyLabel(label);
  const problem = labelProblem(words);
  if (problem) return refuse(problem);

  const supabase = await db();
  const items = await problemsOf(supabase);
  if ("error" in items) return failed("read the problem list", items.error);
  const item = items.find((i) => i.id === id);
  if (!item) return refuse("Élément introuvable.");
  if (item.label === words) return ok();
  if (clash(items, item.department, words, id)) return refuse("Ce problème est déjà dans la liste.");

  const { error } = await supabase.from("list_items").update({ label: words }).eq("id", id);
  if (error) return failed("rename a problem", error);
  await record("list.rename", id, { list: "problem", department: item.department, code: item.code, label: words, previous_label: item.label });
  revalidateApp();
  return ok();
}

/** Moves a problem one place up or down in its service's list (the order of the form). */
export async function moveProblem(id: number, direction: "up" | "down") {
  const denied = await deny("lists.manage");
  if (denied) return denied;
  const supabase = await db();
  const items = await problemsOf(supabase);
  if ("error" in items) return failed("read the problem list", items.error);
  const item = items.find((i) => i.id === id);
  if (!item || item.archived_at) return refuse("Élément introuvable.");

  const list = items.filter((i) => i.department === item.department && !i.archived_at).sort(byPosition);
  const from = list.findIndex((i) => i.id === id);
  const to = direction === "up" ? from - 1 : from + 1;
  if (to < 0 || to >= list.length) return ok();
  [list[from], list[to]] = [list[to], list[from]];

  // positions 10, 20, 30…: only the items whose place changed are written
  const changed = list.map((i, n) => ({ id: i.id, position: (n + 1) * STEP, before: i.position })).filter((i) => i.position !== i.before);
  for (const c of changed) {
    const { error } = await supabase.from("list_items").update({ position: c.position }).eq("id", c.id);
    if (error) return failed("reorder the problem list", error);
  }
  await record("list.move", id, { list: "problem", department: item.department, code: item.code, label: item.label, direction });
  revalidateApp();
  return ok();
}

/** Archives a problem (no longer offered; old requests keep it) or puts it back, last. */
export async function setProblemArchived(id: number, archived: boolean) {
  const denied = await deny("lists.manage");
  if (denied) return denied;
  const supabase = await db();
  const items = await problemsOf(supabase);
  if ("error" in items) return failed("read the problem list", items.error);
  const item = items.find((i) => i.id === id);
  if (!item) return refuse("Élément introuvable.");
  if (Boolean(item.archived_at) === archived) return ok();

  const last = Math.max(0, ...items.filter((i) => i.department === item.department && !i.archived_at).map((i) => i.position));
  const change = archived ? { archived_at: new Date().toISOString() } : { archived_at: null, position: last + STEP };
  const { error } = await supabase.from("list_items").update(change).eq("id", id);
  if (error) return failed(archived ? "archive a problem" : "restore a problem", error);
  await record(archived ? "list.archive" : "list.restore", id, { list: "problem", department: item.department, code: item.code, label: item.label });
  revalidateApp();
  return ok();
}
