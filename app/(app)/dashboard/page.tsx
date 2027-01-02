import type { Metadata } from "next";
import { requireRoute } from "@/lib/server/session";
import { loadMovesOfDay } from "@/lib/server/room-moves";
import { loadHotelData } from "@/utils/loadHotelData";
import { DashboardClient } from "./DashboardClient";

export const metadata: Metadata = { title: "Tableau de bord" };

export default async function DashboardPage() {
  const session = await requireRoute("/dashboard");
  const [{ rooms, reclamationsList }, moves] = await Promise.all([loadHotelData({ rooms: true, tickets: true }), session.role === "reception" ? loadMovesOfDay() : []]);
  return <DashboardClient role={session.role} rooms={rooms} tickets={reclamationsList} moves={moves} />;
}
