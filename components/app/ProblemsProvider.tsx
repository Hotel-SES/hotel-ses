"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { problemCatalog, type ProblemCatalog, type ProblemItem } from "@/lib/problems";

const EMPTY = problemCatalog([]);
const ProblemsContext = createContext<ProblemCatalog>(EMPTY);

/** The hotel's problem list for every screen of the app (forms, labels, filters). */
export function ProblemsProvider({ items, children }: { items: ProblemItem[]; children: ReactNode }) {
  const catalog = useMemo(() => problemCatalog(items), [items]);
  return <ProblemsContext value={catalog}>{children}</ProblemsContext>;
}

/** Labels and choices of the problem list. Outside the app's layout: codes as stored. */
export const useProblems = () => useContext(ProblemsContext);
