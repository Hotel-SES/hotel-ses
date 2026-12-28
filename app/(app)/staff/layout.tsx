import type { ReactNode } from "react";
import { requireRoute } from "@/lib/server/session";
import { loadUsualWeek } from "@/lib/server/calendar";
import { loadHotelData } from "@/utils/loadHotelData";
import { StaffProvider } from "./StaffProvider";

/**
 * Staff section (/staff, /staff/shifts): staff and the usual working week, shared by the
 * two pages. The services and fonctions are edited in « Configuration » (/admin/config). The layout stays mounted across them, so open
 * forms survive switching tabs.
 */
export default async function StaffLayout({ children }: { children: ReactNode }) {
  const session = await requireRoute("/staff");
  const [{ staffList, awaitingStaff }, usual] = await Promise.all([loadHotelData({ staff: true }), loadUsualWeek()]);
  return (
    <StaffProvider staff={staffList} awaiting={awaitingStaff} usual={usual} isAdmin={session.role === "admin"}>
      {children}
    </StaffProvider>
  );
}
