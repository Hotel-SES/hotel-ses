"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { usePathname, useRouter } from "next/navigation";
import { CalendarDays, Users } from "lucide-react";
import type { Staff } from "@/utils/roomsData";
import { AnimatedTabs } from "@/components/ui/animated-tabs";
import { useServices } from "@/components/app/HotelLists";
import { useActions } from "@/hooks/useActions";
import { useConfirm } from "@/hooks/useConfirm";
import { useStaffDirectory } from "@/hooks/useStaffDirectory";
import type { UsualDay } from "@/lib/calendar";

/** The services as the staff pages show them (names and filters); they are edited in « Configuration ». */
export type StaffServices = {
  name: (code?: string | null) => string;
  /** Open services, in « Configuration » order. */
  active: { value: string; label: string }[];
  filterOptions: { value: string; label: string }[];
};

type StaffSection = {
  people: ReturnType<typeof useStaffDirectory>;
  services: StaffServices;
  pending: boolean;
  /** Everyone's usual week (work_schedule). */
  usual: UsualDay[];
};

const StaffContext = createContext<StaffSection | null>(null);

export function useStaffSection(): StaffSection {
  const value = useContext(StaffContext);
  if (!value) throw new Error("useStaffSection must be used inside the staff layout");
  return value;
}

const TABS = [
  { href: "/staff", label: "Annuaire", icon: <Users className="size-4" aria-hidden /> },
  { href: "/staff/shifts", label: "Horaires", icon: <CalendarDays className="size-4" aria-hidden /> },
];

/** Staff and the usual working week, shared by the two staff pages, plus their tabs (links). */
export function StaffProvider({ staff, usual, isAdmin, children }: { staff: Staff[]; usual: UsualDay[]; isAdmin: boolean; children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const actions = useActions();
  const confirm = useConfirm(actions);
  const catalog = useServices();
  const services = useMemo<StaffServices>(
    () => ({
      name: (code) => (code ? catalog.name(code) : ""),
      active: catalog.staffOptions(),
      filterOptions: [{ value: "ALL", label: "Tous les services" }, ...catalog.all.map((s) => ({ value: s.code, label: s.name }))],
    }),
    [catalog]
  );
  const people = useStaffDirectory(actions, staff, confirm.ask, isAdmin);

  const badges: Record<string, number> = { "/staff": people.staff.length };

  return (
    <StaffContext.Provider value={{ people, services, pending: actions.isPending, usual }}>
      <AnimatedTabs
        tabs={TABS.map((t) => ({ id: t.href, label: t.label, icon: t.icon, badge: badges[t.href] }))}
        activeTab={TABS.find((t) => t.href === pathname)?.href ?? "/staff"}
        onChange={(href) => router.push(href, { scroll: false })}
        renderContent={false}
        tabsContainerClassName="no-scrollbar max-w-full overflow-x-auto"
      />
      {children}
      {people.formElement}
      {confirm.element}
    </StaffContext.Provider>
  );
}
