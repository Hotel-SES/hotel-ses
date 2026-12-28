import type { Staff } from "@/utils/roomsData";

export const SHIFT_STATUS: Record<Staff["shift_status"], { label: string; tone: "success" | "neutral" | "warning" }> = {
  ON_SHIFT: { label: "En service", tone: "success" },
  OFF_SHIFT: { label: "Hors service", tone: "neutral" },
  ON_BREAK: { label: "En pause", tone: "warning" },
};

export type NewStaffInput = { full_name: string; role: string; department: string; phone_number?: string; is_supervisor: boolean };

export const staffDepartment = (s: Pick<Staff, "department">) => s.department || "RECEPTION";

export const chefOf = (staff: readonly Staff[], department: string) => staff.find((s) => s.is_supervisor && staffDepartment(s) === department);

export function headcountByDepartment(staff: readonly Staff[], label: (code: string) => string) {
  const counts = new Map<string, { onShift: number; offShift: number }>();
  for (const s of staff) {
    const dept = staffDepartment(s);
    const c = counts.get(dept) ?? { onShift: 0, offShift: 0 };
    if (s.shift_status === "ON_SHIFT") c.onShift++;
    else c.offShift++;
    counts.set(dept, c);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1].onShift + b[1].offShift - (a[1].onShift + a[1].offShift))
    .map(([dept, values]) => ({ label: label(dept), values }));
}
