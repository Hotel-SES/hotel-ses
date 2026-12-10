import type { Metadata } from "next";
import { ShiftsTab } from "../tabs";

export const metadata: Metadata = { title: "Horaires" };

export default function StaffShiftsPage() {
  return <ShiftsTab />;
}
