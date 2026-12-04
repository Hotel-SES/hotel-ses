import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { PROBLEM_COLUMNS, problemCatalog, type ProblemCatalog, type ProblemItem } from "@/lib/problems";
import type { SupabaseClient } from "@supabase/supabase-js";

/** The hotel's problem list, archived items included (old requests still name them). Cached per request. */
export const loadProblems = cache(async (): Promise<ProblemItem[]> => {
  const supabase = createClient(await cookies());
  return readProblems(supabase);
});

/** The list through a given client (the server's secret key, for notifications). */
export async function readProblems(supabase: SupabaseClient): Promise<ProblemItem[]> {
  const { data, error } = await supabase.from("list_items").select(PROBLEM_COLUMNS).eq("list", "problem");
  // without it, requests show their codes: worse, but not a reason to fail the page
  if (error) console.error("Failed to load the problem list:", error);
  return (data ?? []) as ProblemItem[];
}

export const loadProblemCatalog = async (): Promise<ProblemCatalog> => problemCatalog(await loadProblems());
