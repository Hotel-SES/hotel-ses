import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { PROBLEM_COLUMNS, problemCatalog, type ProblemCatalog, type ProblemItem } from "@/lib/problems";
import { JOB_COLUMNS, SERVICE_COLUMNS, type BlockItem, type ChannelItem, type GuestServiceItem, type JobItem, type Service } from "@/lib/lists";
import type { Deadlines } from "@/lib/deadlines";
import type { SupabaseClient } from "@supabase/supabase-js";

async function listItems(supabase: SupabaseClient, list: "problem" | "block" | "channel" | "guest_service"): Promise<ProblemItem[]> {
  const { data, error } = await supabase.from("list_items").select(PROBLEM_COLUMNS).eq("list", list);
  if (error) throw new Error(`Could not load the list ${list}: ${error.message}`);
  return (data ?? []) as ProblemItem[];
}

export const loadProblems = cache(async (): Promise<ProblemItem[]> => readProblems(createClient(await cookies())));

export const readProblems = (supabase: SupabaseClient) => listItems(supabase, "problem");

export const loadProblemCatalog = async (): Promise<ProblemCatalog> => problemCatalog(await loadProblems());

export const loadJobs = cache(async (): Promise<JobItem[]> => {
  const { data, error } = await createClient(await cookies()).from("list_items").select(JOB_COLUMNS).eq("list", "job");
  if (error) throw new Error(`Could not load the list job: ${error.message}`);
  return (data ?? []) as JobItem[];
});

export const loadBlocks = cache(async (): Promise<BlockItem[]> => listItems(createClient(await cookies()), "block"));

export const loadChannels = cache(async (): Promise<ChannelItem[]> => listItems(createClient(await cookies()), "channel"));

export const loadGuestServiceTypes = cache(async (): Promise<GuestServiceItem[]> => listItems(createClient(await cookies()), "guest_service"));

export const loadServices = cache(async (): Promise<Service[]> => {
  const { data, error } = await createClient(await cookies()).from("departments").select(SERVICE_COLUMNS).order("id", { ascending: true });
  if (error) throw new Error(`Could not load the services: ${error.message}`);
  return (data ?? []) as Service[];
});

export async function orEmpty<T>(load: Promise<T[]>): Promise<T[]> {
  try {
    return await load;
  } catch (error) {
    console.error(error);
    return [];
  }
}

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
