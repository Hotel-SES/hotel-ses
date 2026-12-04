"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { problemCatalog, type ProblemCatalog, type ProblemItem } from "@/lib/problems";
import { blockCatalog, jobCatalog, serviceCatalog, type BlockItem, type ItemCatalog, type JobCatalog, type JobItem, type Service, type ServiceCatalog } from "@/lib/lists";
import { NO_HOTEL, type Hotel } from "@/lib/hotel";
import type { LayoutOptions } from "@/lib/rooms";
import { departmentLabel } from "@/lib/format";

interface HotelLists {
  hotel: Hotel;
  problems: ProblemCatalog;
  jobs: JobCatalog;
  blocks: ItemCatalog;
  services: ServiceCatalog;
}

const EMPTY: HotelLists = { hotel: NO_HOTEL, problems: problemCatalog([]), jobs: jobCatalog([]), blocks: blockCatalog([]), services: serviceCatalog([], departmentLabel) };
const HotelListsContext = createContext<HotelLists>(EMPTY);

/** The hotel's settings and lists (lib/hotel.ts, lib/lists.ts) for every screen of the app: forms, labels, the plan. */
export function HotelListsProvider({
  hotel,
  problems,
  jobs,
  blocks,
  services,
  children,
}: {
  hotel: Hotel;
  problems: ProblemItem[];
  jobs: JobItem[];
  blocks: BlockItem[];
  services: Service[];
  children: ReactNode;
}) {
  const value = useMemo(
    () => ({ hotel, problems: problemCatalog(problems), jobs: jobCatalog(jobs), blocks: blockCatalog(blocks), services: serviceCatalog(services, departmentLabel) }),
    [hotel, problems, jobs, blocks, services]
  );
  return <HotelListsContext value={value}>{children}</HotelListsContext>;
}

/** The hotel's settings (name, plan…). Outside the app's layout: the product's name. */
export const useHotel = () => useContext(HotelListsContext).hotel;
/** Labels and choices of the problem list. Outside the app's layout: codes as stored. */
export const useProblems = () => useContext(HotelListsContext).problems;
/** Job titles: labels and choices. */
export const useJobs = () => useContext(HotelListsContext).jobs;
/** Blocks of the building: names, order and choices. */
export const useBlocks = () => useContext(HotelListsContext).blocks;
/** Services: names, and which receive requests. */
export const useServices = () => useContext(HotelListsContext).services;

/** How the room plan is drawn: block names and order, corridors by parity or not. */
export function useRoomLayout(): LayoutOptions {
  const { blocks, hotel } = useContext(HotelListsContext);
  return useMemo(() => ({ blockName: blocks.label, blockOrder: blocks.order, sidesByParity: hotel.room_sides_by_parity }), [blocks, hotel]);
}
