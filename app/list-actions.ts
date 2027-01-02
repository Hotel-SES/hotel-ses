"use server";

import { PROBLEM_COLUMNS, PROBLEM_LABEL_MAX, codeFor, labelProblem, tidyLabel, type ProblemItem } from "@/lib/problems";
import { DEADLINE_CHOICES, deadlineName, type DeadlineKey } from "@/lib/deadlines";
import { JOB_COLUMNS } from "@/lib/lists";
import { isRole, type Role } from "@/lib/roles";
import type { Capability } from "@/lib/permissions";
import { db, failed, ok, record, refuse, revalidateApp, type Db } from "@/lib/server/actions-kit";
import { clash as changedSince, stale, stillAs } from "@/lib/server/clash";
import { deny } from "@/lib/server/session";
import { createAdminClient } from "@/utils/supabase/admin";
import { stripAccents } from "@/lib/search";

type List = "problem" | "job" | "block" | "channel" | "guest_service";
type Item = ProblemItem & { list: List; locked?: boolean };

const CAPABILITY: Record<List, Capability> = { problem: "lists.manage", job: "lists.manage", block: "rooms.inventory", channel: "lists.manage", guest_service: "lists.manage" };
const LOCKED = "« Administrateur » est protégé : seul son ordre peut changer.";

const STEP = 10;
const NOUN: Record<List, { already: string; archived: string; fallback: string }> = {
  problem: { already: "Ce problème est déjà dans la liste.", archived: "Ce problème existe déjà, archivé : rétablissez-le.", fallback: "probleme" },
  job: { already: "Cette fonction est déjà dans la liste.", archived: "Cette fonction existe déjà, archivée : rétablissez-la.", fallback: "fonction" },
  block: { already: "Ce bloc est déjà dans la liste.", archived: "Ce bloc existe déjà, archivé : rétablissez-le.", fallback: "bloc" },
  channel: { already: "Ce canal est déjà dans la liste.", archived: "Ce canal existe déjà, archivé : rétablissez-le.", fallback: "canal" },
  guest_service: { already: "Ce service client est déjà dans la liste.", archived: "Ce service client existe déjà, archivé : rétablissez-le.", fallback: "service-client" },
};

const NAMED: Record<List, { the: string; feminine: boolean }> = {
  problem: { the: "Le problème", feminine: false },
  job: { the: "La fonction", feminine: true },
  block: { the: "Le bloc", feminine: false },
  channel: { the: "Le canal", feminine: false },
  guest_service: { the: "Le service client", feminine: false },
};

const itemChanged = (supabase: Db, list: List, id: number, label: string) => changedSince(supabase, "list_items", { id }, `${NAMED[list].the} « ${label} »`, NAMED[list].feminine);

const isSeenText = (seen: unknown): seen is string => typeof seen === "string" && seen.length <= 200;

async function itemsOf(supabase: Db, list: List): Promise<Item[] | { error: { message: string } }> {
  const { data, error } = await supabase.from("list_items").select(`${list === "job" ? JOB_COLUMNS : PROBLEM_COLUMNS}, list`).eq("list", list);
  return error ? { error } : ((data ?? []) as unknown as Item[]);
}

async function managedList(supabase: Db, id: number): Promise<{ list: List } | { denied: { success: false; error: string } }> {
  const list = await listOfItem(supabase, id);
  const denied = await deny(CAPABILITY[list ?? "problem"]);
  if (denied) return { denied };
  return list ? { list } : { denied: refuse("Élément introuvable.") };
}

async function listOfItem(supabase: Db, id: number): Promise<List | null> {
  const { data } = await supabase.from("list_items").select("list").eq("id", id).maybeSingle();
  return typeof data?.list === "string" && Object.hasOwn(CAPABILITY, data.list) ? (data.list as List) : null;
}

const sameLabel = (a: string, b: string) => tidyLabel(a).localeCompare(tidyLabel(b), "fr", { sensitivity: "base" }) === 0;

function clash(items: readonly Item[], list: List, department: string | null, label: string, except?: number): Item | null {
  return items.find((i) => i.id !== except && (list !== "problem" || i.department === department) && sameLabel(i.label, label)) ?? null;
}

async function openService(supabase: Db, department: string) {
  const { data, error } = await supabase.from("departments").select("code").eq("code", department).is("archived_at", null).maybeSingle();
  if (error) console.error("Failed to check the service:", error);
  return Boolean(data);
}

async function receivesRequests(supabase: Db, department: string) {
  const { data, error } = await supabase.from("departments").select("code").eq("code", department).eq("receives_requests", true).maybeSingle();
  if (error) console.error("Failed to check the service:", error);
  return Boolean(data);
}

async function insertItem(supabase: Db, list: List, department: string | null, words: string, accessRole?: Role) {
  const items = await itemsOf(supabase, list);
  if ("error" in items) return failed(`read the list ${list}`, items.error);
  const existing = clash(items, list, department, words);
  if (existing) return refuse(existing.archived_at ? NOUN[list].archived : NOUN[list].already);

  const last = Math.max(0, ...items.filter((i) => i.department === department && !i.archived_at).map((i) => i.position));
  const code = codeFor(words, new Set(items.map((i) => i.code)), NOUN[list].fallback);
  const { data, error } = await supabase
    .from("list_items")
    .insert({ list, department, code, label: words, position: last + STEP, ...(accessRole ? { access_role: accessRole } : {}) })
    .select(PROBLEM_COLUMNS)
    .single();
  if (error) return failed(`add to the list ${list}`, error);
  return ok(data as ProblemItem);
}

export async function addProblem(department: string, label: string) {
  const denied = await deny("lists.manage");
  if (denied) return denied;
  const words = tidyLabel(label);
  const problem = labelProblem(words);
  if (problem) return refuse(problem);
  const supabase = await db();
  if (!(await receivesRequests(supabase, department))) return refuse("Ce service ne reçoit pas de requêtes.");

  const added = await insertItem(supabase, "problem", department, words);
  if (!added.success) return added;
  await record("list.create", added.data.id, { list: "problem", department, code: added.data.code, label: words });
  revalidateApp();
  return added;
}

const accessRefusal = (accessRole: unknown) =>
  !isRole(accessRole) ? "Accès non valide." : accessRole === "admin" ? "Seule la fonction « Administrateur » donne l’accès administrateur." : null;

export async function addJob(label: string, department: string, accessRole: Role) {
  const denied = await deny("lists.manage");
  if (denied) return denied;
  const words = tidyLabel(label);
  const problem = labelProblem(words) ?? accessRefusal(accessRole);
  if (problem) return refuse(problem);
  const supabase = await db();
  if (!(await openService(supabase, department))) return refuse("Ce service n’est pas dans la liste des services.");

  const added = await insertItem(supabase, "job", department, words, accessRole);
  if (!added.success) return added;
  await record("list.create", added.data.id, { list: "job", department, code: added.data.code, label: words, access_role: accessRole });
  revalidateApp();
  return added;
}

type Refused = { success: false; error: string };
type EditableJob = { id: number; code: string; label: string; department: string; access_role: string };

async function editableJob(supabase: Db, id: number): Promise<{ refusal: Refused } | { job: EditableJob }> {
  const { data, error } = await supabase.from("list_items").select(JOB_COLUMNS).eq("id", id).eq("list", "job").maybeSingle();
  if (error) return { refusal: failed("read a fonction", error) };
  if (!data) return { refusal: refuse("Fonction introuvable.") };
  if (data.locked) return { refusal: refuse(LOCKED) };
  return { job: data as EditableJob };
}

export async function setJobAccess(id: number, accessRole: Role, seen: string | null) {
  const denied = await deny("lists.manage");
  if (denied) return denied;
  const problem = accessRefusal(accessRole);
  if (problem) return refuse(problem);
  if (seen !== null && !isSeenText(seen)) return refuse("Accès non valide.");
  const supabase = await db();
  const found = await editableJob(supabase, id);
  if ("refusal" in found) return found.refusal;
  if (found.job.access_role === accessRole) return ok();

  const { data, error } = await stillAs(supabase.from("list_items").update({ access_role: accessRole }).eq("id", id), { access_role: seen }).select("id");
  if (error) return failed("set a fonction's access", error);
  if (!data?.length) return itemChanged(supabase, "job", id, found.job.label);
  await record("list.access", id, { list: "job", department: found.job.department, code: found.job.code, label: found.job.label, access_role: accessRole, previous_access_role: seen });
  revalidateApp();
  return ok();
}

export async function moveJobToService(id: number, department: string, seen: string) {
  const denied = await deny("lists.manage");
  if (denied) return denied;
  if (typeof department !== "string" || !isSeenText(seen)) return refuse("Ce service n’est pas dans la liste des services.");
  const supabase = await db();
  const found = await editableJob(supabase, id);
  if ("refusal" in found) return found.refusal;
  if (found.job.department === department) return ok();
  if (!(await openService(supabase, department))) return refuse("Ce service n’est pas dans la liste des services.");

  const items = await itemsOf(supabase, "job");
  if ("error" in items) return failed("read the list job", items.error);
  const last = Math.max(0, ...items.filter((i) => i.department === department && !i.archived_at).map((i) => i.position));
  const { data, error } = await stillAs(supabase.from("list_items").update({ department, position: last + STEP }).eq("id", id), { department: seen }).select("id");
  if (error) return failed("move a fonction to another service", error);
  if (!data?.length) return itemChanged(supabase, "job", id, found.job.label);
  await record("list.service", id, { list: "job", department, previous_department: seen, code: found.job.code, label: found.job.label });
  revalidateApp();
  return ok();
}

export async function addBlock(label: string) {
  const denied = await deny("rooms.inventory");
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

export async function addChannel(label: string) {
  const denied = await deny("lists.manage");
  if (denied) return denied;
  const words = tidyLabel(label);
  const problem = labelProblem(words);
  if (problem) return refuse(problem);

  const added = await insertItem(await db(), "channel", null, words);
  if (!added.success) return added;
  await record("list.create", added.data.id, { list: "channel", code: added.data.code, label: words });
  revalidateApp();
  return added;
}

export async function addGuestServiceType(label: string) {
  const denied = await deny("lists.manage");
  if (denied) return denied;
  const words = tidyLabel(label);
  const problem = labelProblem(words);
  if (problem) return refuse(problem);

  const added = await insertItem(await db(), "guest_service", null, words);
  if (!added.success) return added;
  await record("list.create", added.data.id, { list: "guest_service", code: added.data.code, label: words });
  revalidateApp();
  return added;
}

export async function renameListItem(id: number, label: string, seen: string) {
  if (!isSeenText(seen)) return refuse("Élément introuvable.");
  const supabase = await db();
  const managed = await managedList(supabase, id);
  if ("denied" in managed) return managed.denied;
  const { list } = managed;
  const words = tidyLabel(label);
  const problem = labelProblem(words);
  if (problem) return refuse(problem);

  const items = await itemsOf(supabase, list);
  if ("error" in items) return failed(`read the list ${list}`, items.error);
  const item = items.find((i) => i.id === id);
  if (!item) return refuse("Élément introuvable.");
  if (item.locked) return refuse(LOCKED);
  if (item.label === words) return ok();
  if (clash(items, list, item.department, words, id)) return refuse(NOUN[list].already);

  const { data, error } = await supabase.from("list_items").update({ label: words }).eq("id", id).eq("label", seen).select("id");
  if (error) return failed(`rename an item of ${list}`, error);
  if (!data?.length) return itemChanged(supabase, list, id, seen);
  await record("list.rename", id, { list, department: item.department, code: item.code, label: words, previous_label: seen });
  revalidateApp();
  return ok();
}

export async function moveListItem(id: number, direction: "up" | "down", neighbor: number) {
  if ((direction !== "up" && direction !== "down") || !Number.isSafeInteger(neighbor)) return refuse("Élément introuvable.");
  const supabase = await db();
  const managed = await managedList(supabase, id);
  if ("denied" in managed) return managed.denied;
  const { list } = managed;

  const { data: moved, error } = await supabase.rpc("move_list_item", { p_id: id, p_up: direction === "up", p_neighbor: neighbor });
  if (error) return failed(`reorder the list ${list}`, error);
  if (!moved) return stale("L’ordre a changé entre-temps. Rien n’a été enregistré : voici l’ordre à jour.");
  const { data: item } = await supabase.from("list_items").select("department, code, label").eq("id", id).maybeSingle();
  await record("list.move", id, { list, department: item?.department ?? null, code: item?.code ?? null, label: item?.label ?? null, direction });
  revalidateApp();
  return ok();
}

export async function setListItemArchived(id: number, archived: boolean) {
  const supabase = await db();
  const managed = await managedList(supabase, id);
  if ("denied" in managed) return managed.denied;
  const { list } = managed;
  const items = await itemsOf(supabase, list);
  if ("error" in items) return failed(`read the list ${list}`, items.error);
  const item = items.find((i) => i.id === id);
  if (!item) return refuse("Élément introuvable.");
  if (item.locked) return refuse(LOCKED);
  if (Boolean(item.archived_at) === archived) return ok();
  if (!archived && list === "job" && item.department && !(await openService(supabase, item.department))) return refuse("Son service est archivé : rétablissez d’abord le service, ou changez la fonction de service.");
  if (archived && list === "job" && items.filter((i) => !i.archived_at).length === 1) return refuse("Il faut au moins une fonction.");
  if (archived && list === "block" && items.filter((i) => !i.archived_at).length === 1) return refuse("Il faut au moins un bloc.");
  if (archived && list === "guest_service" && items.filter((i) => !i.archived_at).length === 1) return refuse("Il faut au moins un service client.");

  const last = Math.max(0, ...items.filter((i) => i.department === item.department && !i.archived_at).map((i) => i.position));
  const change = archived ? { archived_at: new Date().toISOString() } : { archived_at: null, position: last + STEP };
  const { error } = await supabase.from("list_items").update(change).eq("id", id);
  if (error) return failed(archived ? `archive an item of ${list}` : `restore an item of ${list}`, error);
  await record(archived ? "list.archive" : "list.restore", id, { list, department: item.department, code: item.code, label: item.label });
  revalidateApp();
  return ok();
}

export async function setServiceReceivesRequests(code: string, receives: boolean) {
  const denied = await deny("lists.manage");
  if (denied) return denied;
  const supabase = await db();
  const { data: services, error: readError } = await supabase.from("departments").select("id, code, name, receives_requests");
  if (readError) return failed("read the services", readError);
  const service = services?.find((s) => s.code === code);
  if (!service) return refuse("Service introuvable.");
  if (service.receives_requests === receives) return ok();
  if (!receives && !services.some((s) => s.code !== code && s.receives_requests)) return refuse("Au moins un service doit recevoir les requêtes.");

  const { data: found, error } = await supabase.rpc("set_department_receives_requests", { p_code: code, p_receives: receives });
  if (error) return failed("switch a service's requests", error);
  if (!found) return refuse("Service introuvable.");
  await record("service.requests", service.id, { code, name: service.name, receives_requests: receives });
  revalidateApp();
  return ok();
}

export async function adoptOtherProblem(input: { department: string; label: string; names: string[]; move: boolean }) {
  const denied = await deny("lists.manage");
  if (denied) return denied;
  const words = tidyLabel(input.label);
  const problem = labelProblem(words);
  if (problem) return refuse(problem);
  const names = [...new Set(input.names.filter((n) => typeof n === "string" && n.length <= PROBLEM_LABEL_MAX))].slice(0, 50);
  if (input.move && !names.length) return refuse("Choisissez au moins un nom à déplacer.");

  const supabase = await db();
  if (!(await receivesRequests(supabase, input.department))) return refuse("Ce service ne reçoit pas de requêtes.");
  const items = await itemsOf(supabase, "problem");
  if ("error" in items) return failed("read the list problem", items.error);
  const same = clash(items, "problem", input.department, words);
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

const SERVICE_NAME_MIN = 2;
const SERVICE_NAME_MAX = 60;

function serviceCode(name: string) {
  return stripAccents(name)
    .toUpperCase()
    .replace(/[^A-Z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
}

type ServiceRow = { id: number; code: string; name: string; receives_requests: boolean; archived_at: string | null; system: boolean };

async function readServices(supabase: Db): Promise<ServiceRow[] | { error: { message: string } }> {
  const { data, error } = await supabase.from("departments").select("id, code, name, receives_requests, archived_at, system");
  return error ? { error } : ((data ?? []) as ServiceRow[]);
}

const nameProblem = (words: string) =>
  words.length < SERVICE_NAME_MIN || words.length > SERVICE_NAME_MAX ? `Le nom d’un service fait de ${SERVICE_NAME_MIN} à ${SERVICE_NAME_MAX} caractères.` : null;

export async function addService(name: string) {
  const denied = await deny("lists.manage");
  if (denied) return denied;
  const words = tidyLabel(name);
  const problem = nameProblem(words);
  if (problem) return refuse(problem);
  const supabase = await db();
  const services = await readServices(supabase);
  if ("error" in services) return failed("read the services", services.error);
  const same = services.find((s) => sameLabel(s.name, words));
  if (same) return refuse(same.archived_at ? "Ce service existe déjà, archivé : rétablissez-le." : "Ce service est déjà dans la liste.");
  const base = serviceCode(words) || "SERVICE";
  const taken = new Set(services.map((s) => s.code));
  let code = base;
  for (let n = 2; taken.has(code); n++) code = `${base}_${n}`;

  const { data, error } = await supabase.from("departments").insert({ code, name: words, icon: "building-2" }).select("id, code, name").single();
  if (error) return failed("add a service", error);
  await record("service.create", data.id, { code, name: words });
  revalidateApp();
  return ok(data);
}

export async function renameService(code: string, name: string, seen: string) {
  const denied = await deny("lists.manage");
  if (denied) return denied;
  if (!isSeenText(seen)) return refuse("Service introuvable.");
  const words = tidyLabel(name);
  const problem = nameProblem(words);
  if (problem) return refuse(problem);
  const supabase = await db();
  const services = await readServices(supabase);
  if ("error" in services) return failed("read the services", services.error);
  const service = services.find((s) => s.code === code);
  if (!service) return refuse("Service introuvable.");
  if (service.name === words) return ok();
  if (services.some((s) => s.code !== code && sameLabel(s.name, words))) return refuse("Ce service est déjà dans la liste.");

  const { data, error } = await supabase.from("departments").update({ name: words, updated_at: new Date().toISOString() }).eq("id", service.id).eq("name", seen).select("id");
  if (error) return failed("rename a service", error);
  if (!data?.length) return changedSince(supabase, "departments", { id: service.id }, `Le service « ${seen} »`);
  await record("service.edit", service.id, { code, name: words, previous_name: seen });
  revalidateApp();
  return ok();
}

export async function setServiceArchived(code: string, archived: boolean) {
  const denied = await deny("lists.manage");
  if (denied) return denied;
  const supabase = await db();
  const services = await readServices(supabase);
  if ("error" in services) return failed("read the services", services.error);
  const service = services.find((s) => s.code === code);
  if (!service) return refuse("Service introuvable.");
  if (Boolean(service.archived_at) === archived) return ok();
  if (archived) {
    if (service.system) return refuse(`${service.name} est utilisé par l’application : il ne peut pas être archivé.`);
    if (service.receives_requests && !services.some((s) => s.code !== code && s.receives_requests)) return refuse("Au moins un service doit recevoir les requêtes.");
    const { count, error: countError } = await createAdminClient().from("staff").select("id", { count: "exact", head: true }).eq("department", code);
    if (countError) return failed("count a service's people", countError);
    if (count) return refuse(`${count} ${count < 2 ? "personne travaille" : "personnes travaillent"} dans ce service : changez-${count < 2 ? "la" : "les"} de service d’abord (Personnel).`);
  }

  const change = archived ? { archived_at: new Date().toISOString(), receives_requests: false } : { archived_at: null };
  const { error } = await supabase.from("departments").update({ ...change, updated_at: new Date().toISOString() }).eq("id", service.id);
  if (error) return failed(archived ? "archive a service" : "restore a service", error);
  await record(archived ? "service.archive" : "service.restore", service.id, { code, name: service.name });
  revalidateApp();
  return ok();
}

const isDeadline = (minutes: unknown) => typeof minutes === "number" && DEADLINE_CHOICES.includes(minutes);
const DEADLINE_KEYS: readonly DeadlineKey[] = ["emergency", "high", "standard", "direction"];

export async function setDeadline(key: DeadlineKey, minutes: number, seen: number) {
  const denied = await deny("lists.manage");
  if (denied) return denied;
  if (!DEADLINE_KEYS.includes(key) || !isDeadline(minutes) || !Number.isSafeInteger(seen)) return refuse("Délai non valide.");
  const { data: changed, error } = await (await db()).rpc("set_hotel_deadline", { p_which: key, p_minutes: minutes, p_seen: seen });
  if (error?.code === "23514") return stale("Une priorité plus urgente ne peut pas avoir plus de temps. Rien n’a été enregistré : voici les délais à jour.");
  if (error) return failed("set a deadline", error);
  if (!changed) return stale("Ce délai a été modifié entre-temps. Rien n’a été enregistré : voici la version à jour.");
  await record("list.deadline", null, { list: "deadline", key, label: deadlineName(key), minutes, previous_minutes: seen });
  revalidateApp();
  return ok();
}

export async function setProblemDeadline(id: number, minutes: number | null, seen: number | null) {
  const denied = await deny("lists.manage");
  if (denied) return denied;
  if (!Number.isSafeInteger(id) || (minutes !== null && !isDeadline(minutes)) || (seen !== null && !Number.isSafeInteger(seen))) return refuse("Délai non valide.");
  const supabase = await db();
  const { data: item } = await supabase.from("list_items").select("department, code, label").eq("id", id).eq("list", "problem").maybeSingle();
  if (!item) return refuse("Élément introuvable.");
  const { data, error } = await stillAs(supabase.from("list_items").update({ resolve_minutes: minutes }).eq("id", id), { resolve_minutes: seen }).select("id");
  if (error) return failed("set a problem's deadline", error);
  if (!data?.length) return itemChanged(supabase, "problem", id, item.label);
  await record("list.deadline", id, { list: "problem", department: item.department, code: item.code, label: item.label, minutes, previous_minutes: seen });
  revalidateApp();
  return ok();
}
