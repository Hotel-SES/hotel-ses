"use client";

import { useMemo } from "react";
import { useJobs } from "@/components/app/HotelLists";
import { staffDepartment } from "./staff";
import { useUrlFilters } from "@/hooks/useUrlFilters";
import type { useStaffDirectory } from "@/hooks/useStaffDirectory";
import type { StaffServices } from "@/app/(app)/staff/StaffProvider";
import { DirectoryView, type DutyTab } from "./DirectoryView";

/* The staff screen, wired to the hooks the staff layout holds. */

/** In the URL (/staff?q=…&service=…&duty=ON|OFF|ALL). Kept here, not in the layout's hook: the roster page has its own `q`. */
const DIRECTORY_FILTERS = { q: "", service: "ALL", duty: "ON" };

/** The staff directory: the layout's staff state plus this page's search and service filter. */
export function StaffDirectoryPanel({
  people,
  services,
  pending,
}: {
  people: ReturnType<typeof useStaffDirectory>;
  services: StaffServices;
  pending: boolean;
}) {
  const [filters, setFilters] = useUrlFilters(DIRECTORY_FILTERS);
  const duty = filters.q.trim() ? undefined : (filters.duty as DutyTab);
  const jobs = useJobs();
  const rows = useMemo(() => {
    const q = filters.q.trim().toLowerCase();
    return people.staff.filter(
      (s) =>
        (filters.service === "ALL" || staffDepartment(s) === filters.service) &&
        (!duty || duty === "ALL" || (s.shift_status === "ON_SHIFT") === (duty === "ON")) &&
        (!q || s.full_name.toLowerCase().includes(q) || jobs.label(s.role).toLowerCase().includes(q))
    );
  }, [people.staff, filters.service, filters.q, duty, jobs]);

  return (
    <DirectoryView
      staff={people.staff}
      rows={rows}
      onShiftCount={people.onShiftCount}
      tab={duty}
      onTabChange={(tab) => setFilters({ duty: tab, q: "" })}
      search={filters.q}
      onSearchChange={(q) => setFilters({ q })}
      department={filters.service}
      onDepartmentChange={(service) => setFilters({ service })}
      departmentOptions={services.filterOptions}
      departmentName={services.name}
      pending={pending}
      onToggleShift={people.toggleShift}
      onMarkAbsent={people.askAbsent}
      onRemove={people.askRemove}
      onEdit={people.openEdit}
      onAdd={people.openCreate}
    />
  );
}
