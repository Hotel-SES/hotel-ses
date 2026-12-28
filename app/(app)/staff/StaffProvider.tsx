"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import type { Staff } from "@/utils/roomsData";
import { useServices } from "@/components/app/HotelLists";
import { useActions } from "@/hooks/useActions";
import { useConfirm } from "@/hooks/useConfirm";
import { useStaffDirectory } from "@/hooks/useStaffDirectory";
import type { UsualDay } from "@/lib/calendar";

export type StaffServices = {
  name: (code?: string | null) => string;
  filterOptions: { value: string; label: string }[];
};

type StaffSection = {
  people: ReturnType<typeof useStaffDirectory>;
  awaiting: Staff[];
  services: StaffServices;
  pending: boolean;
  usual: UsualDay[];
};

const StaffContext = createContext<StaffSection | null>(null);

export function useStaffSection(): StaffSection {
  const value = useContext(StaffContext);
  if (!value) throw new Error("useStaffSection must be used inside the staff layout");
  return value;
}

export function StaffProvider({ staff, awaiting, usual, isAdmin, children }: { staff: Staff[]; awaiting: Staff[]; usual: UsualDay[]; isAdmin: boolean; children: ReactNode }) {
  const actions = useActions();
  const confirm = useConfirm(actions);
  const catalog = useServices();
  const services = useMemo<StaffServices>(
    () => ({
      name: (code) => (code ? catalog.name(code) : ""),
      filterOptions: [{ value: "ALL", label: "Tous les services" }, ...catalog.all.map((s) => ({ value: s.code, label: s.name }))],
    }),
    [catalog]
  );
  const people = useStaffDirectory(actions, staff, confirm.ask, isAdmin);

  return (
    <StaffContext.Provider value={{ people, awaiting, services, pending: actions.isPending, usual }}>
      {children}
      {people.formElement}
      {confirm.element}
    </StaffContext.Provider>
  );
}
