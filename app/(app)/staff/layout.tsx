import type { ReactNode } from "react";
import { requireRoute } from "@/lib/server/session";
import { loadUsualWeek } from "@/lib/server/calendar";
import { loadHotelData } from "@/utils/loadHotelData";
import { StaffProvider } from "./StaffProvider";

/**
 * Staff section (/staff, /staff/shifts, /staff/services): staff, services and the usual
 * working week, shared by the three pages. The layout stays mounted across them, so open
 * forms survive switching tabs.
 */
export default async function StaffLayout({ children }: { children: ReactNode }) {
  await requireRoute("/staff");
  const [{ staffList, departmentsList }, usual] = await Promise.all([loadHotelData({ staff: true, departments: true }), loadUsualWeek()]);
  return (
    <StaffProvider staff={staffList} departments={departmentsList} usual={usual}>
      {children}
    </StaffProvider>
  );
}
