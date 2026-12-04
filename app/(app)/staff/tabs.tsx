"use client";

import { HoursView } from "@/components/features/hr/HoursView";
import { StaffDirectoryPanel } from "@/components/features/hr/panels";
import { useStaffSection } from "./StaffProvider";

/* The two staff pages: each renders its panel from the state the staff layout holds. */

export function DirectoryTab() {
  const { people, services, pending } = useStaffSection();
  return <StaffDirectoryPanel people={people} services={services} pending={pending} />;
}

export function ShiftsTab() {
  const { people, services, usual } = useStaffSection();
  return <HoursView staff={people.staff} usual={usual} departmentOptions={services.filterOptions} />;
}
