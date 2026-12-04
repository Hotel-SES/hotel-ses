"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { problemCatalog, type ProblemCatalog, type ProblemItem } from "@/lib/problems";
import { jobCatalog, serviceCatalog, type JobCatalog, type JobItem, type Service, type ServiceCatalog } from "@/lib/lists";
import { departmentLabel } from "@/lib/format";

interface HotelLists {
  problems: ProblemCatalog;
  jobs: JobCatalog;
  services: ServiceCatalog;
}

const EMPTY: HotelLists = { problems: problemCatalog([]), jobs: jobCatalog([]), services: serviceCatalog([], departmentLabel) };
const HotelListsContext = createContext<HotelLists>(EMPTY);

/** The hotel's lists (lib/lists.ts) for every screen of the app: forms, labels, filters. */
export function HotelListsProvider({ problems, jobs, services, children }: { problems: ProblemItem[]; jobs: JobItem[]; services: Service[]; children: ReactNode }) {
  const value = useMemo(
    () => ({ problems: problemCatalog(problems), jobs: jobCatalog(jobs), services: serviceCatalog(services, departmentLabel) }),
    [problems, jobs, services]
  );
  return <HotelListsContext value={value}>{children}</HotelListsContext>;
}

/** Labels and choices of the problem list. Outside the app's layout: codes as stored. */
export const useProblems = () => useContext(HotelListsContext).problems;
/** Job titles: labels and choices. */
export const useJobs = () => useContext(HotelListsContext).jobs;
/** Services: names, and which receive requests. */
export const useServices = () => useContext(HotelListsContext).services;
