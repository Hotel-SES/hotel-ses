import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { PROBLEM_COLUMNS, problemCatalog, type ProblemCatalog, type ProblemItem } from "@/lib/problems";
import { JOB_COLUMNS, SERVICE_COLUMNS, type BlockItem, type ChannelItem, type JobItem, type Service } from "@/lib/lists";
import type { Deadlines } from "@/lib/deadlines";
import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * The hotel's lists (lib/lists.ts), read with the signed-in person's rights and cached
 * per request. A failed read throws: an empty list would be shown as the truth (« no
 * service receives requests »). Callers that can do without a list catch it (`orEmpty`).
 */

async function listItems(supabase: SupabaseClient, list: "problem" | "block" | "channel"): Promise<ProblemItem[]> {
  const { data, error } = await supabase.from("list_items").select(PROBLEM_COLUMNS).eq("list", list);
  if (error) throw new Error(`Could not load the list ${list}: ${error.message}`);
  return (data ?? []) as ProblemItem[];
}

/** The problem list, archived items included (old requests still name them). */
export const loadProblems = cache(async (): Promise<ProblemItem[]> => readProblems(createClient(await cookies())));

/** The problem list through a given client (the server's secret key, for notifications). */
export const readProblems = (supabase: SupabaseClient) => listItems(supabase, "problem");

export const loadProblemCatalog = async (): Promise<ProblemCatalog> => problemCatalog(await loadProblems());

/** The job titles, archived ones included (employees may still have them). */
export const loadJobs = cache(async (): Promise<JobItem[]> => {
  const { data, error } = await createClient(await cookies()).from("list_items").select(JOB_COLUMNS).eq("list", "job");
  if (error) throw new Error(`Could not load the list job: ${error.message}`);
  return (data ?? []) as JobItem[];
});

/** The blocks of the building, archived ones included (rooms may still be in them). */
export const loadBlocks = cache(async (): Promise<BlockItem[]> => listItems(createClient(await cookies()), "block"));

/** The channels of marketing events, archived ones included (events may still name them). */
export const loadChannels = cache(async (): Promise<ChannelItem[]> => listItems(createClient(await cookies()), "channel"));

/** Every service of the hotel, archived ones included, in the order they were created. */
export const loadServices = cache(async (): Promise<Service[]> => {
  const { data, error } = await createClient(await cookies()).from("departments").select(SERVICE_COLUMNS).order("id", { ascending: true });
  if (error) throw new Error(`Could not load the services: ${error.message}`);
  return (data ?? []) as Service[];
});

/**
 * A list for a screen that can do without it (the app's shell: labels then show codes,
 * forms offer less), the failure logged. Never for a screen that edits the list.
 */
export async function orEmpty<T>(load: Promise<T[]>): Promise<T[]> {
  try {
    return await load;
  } catch (error) {
    console.error(error);
    return [];
  }
}

/** The deadlines the hotel set, for « Configuration ». */
export async function loadDeadlines(): Promise<Deadlines> {
  const supabase = createClient(await cookies());
  const [hotel, own] = await Promise.all([
    supabase.from("hotels").select("emergency:deadline_emergency, high:deadline_high, standard:deadline_standard, direction:deadline_direction").limit(1).single(),
    supabase.from("list_items").select("id, minutes:resolve_minutes").eq("list", "problem").not("resolve_minutes", "is", null),
  ]);
  const error = hotel.error ?? own.error;
  if (error) throw new Error(`Could not load the deadlines: ${error.message}`);
  return { ...(hotel.data as Omit<Deadlines, "problems">), problems: own.data as Deadlines["problems"] };
}
