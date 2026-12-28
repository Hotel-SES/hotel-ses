import type { ReactNode } from "react";
import { requireRoute } from "@/lib/server/session";
import { loadUsualWeek } from "@/lib/server/calendar";
import { loadHotelData } from "@/utils/loadHotelData";
import { StaffProvider } from "./StaffProvider";

export default async function StaffLayout({ children }: { children: ReactNode }) {
  const session = await requireRoute("/staff");
  const [{ staffList, awaitingStaff }, usual] = await Promise.all([loadHotelData({ staff: true }), loadUsualWeek()]);
  return (
    <StaffProvider staff={staffList} awaiting={awaitingStaff} usual={usual} isAdmin={session.role === "admin"}>
      {children}
    </StaffProvider>
  );
}
