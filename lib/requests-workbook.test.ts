import { describe, expect, it } from "vitest";
import writeExcelFile from "write-excel-file/node";
import { byDepartment } from "./analytics";
import { problemCatalog } from "./problems";
import { requestsWorkbook } from "./requests-workbook";
import type { Reclamation, Staff } from "@/utils/roomsData";

const catalog = problemCatalog([{ id: 1, department: "TECHNICAL", code: "ShowerHose", label: "Flexible de douche", position: 22, archived_at: null }]);
const base = { room_id: 1, description: "=1+1", priority: "HIGH", room: { room_number: "101" } } as const;
const tickets: Reclamation[] = [
  { ...base, id: 1, department: "TECHNICAL", category: "ShowerHose", status: "RESOLVED", created_at: "2026-12-20T23:30:00Z", acknowledged_at: "2026-12-21T00:00:00Z", resolved_at: "2026-12-21T01:00:00Z", resolution_note: "Flexible remplacé" },
  { ...base, id: 2, department: "HOUSEKEEPING", category: "Other", other_problem: "Odeur", status: "OPEN", created_at: "2026-12-21T08:00:00Z" },
];
const period = { from: "2026-12-21", to: "2026-12-21", prevFrom: "2026-12-20", prevTo: "2026-12-20" };
const sheets = requestsWorkbook({ tickets, departments: byDepartment(tickets, period), departmentName: (c) => c, problemLabel: catalog.label });
const cell = (name: string, row: number, header: string) => {
  const data = sheets.find((s) => s.sheet === name)!.data;
  const at = data[0].findIndex((c) => (c as { value: string }).value === header);
  return (data[row][at] as { value: unknown } | null)?.value ?? null;
};

describe("requestsWorkbook", () => {
  it("lists every request, the technical ones again on their own sheet", () => {
    expect(sheets.map((s) => [s.sheet, s.data.length - 1])).toEqual([["Requêtes", 2], ["Maintenance", 1], ["Problèmes", 2], ["Services", 2]]);
    expect(cell("Maintenance", 1, "Problème")).toBe("Flexible de douche");
    expect(cell("Requêtes", 2, "Problème")).toBe("Autre · Odeur");
    expect(cell("Maintenance", 1, "Ce qui a été fait")).toBe("Flexible remplacé");
  });

  it("gives hotel times and durations in hours, empty while unresolved", () => {
    // 23:30 UTC is 00:30 the next day in Tunis
    expect(cell("Requêtes", 1, "Reçue le")).toEqual(new Date("2026-12-21T00:30:00Z"));
    expect(cell("Requêtes", 1, "Délai de résolution (h)")).toBe(1.5);
    expect(cell("Requêtes", 1, "Prise en charge → résolution (h)")).toBe(1);
    expect(cell("Requêtes", 2, "Délai de résolution (h)")).toBeNull();
  });

  it("counts the chef apart from the employees, only when given the staff", () => {
    const person = (id: number, full_name: string, is_supervisor: boolean) => ({ id, full_name, department: "SECURITY", is_supervisor, shift_status: "ON_SHIFT" }) as Staff;
    const teams = requestsWorkbook({ tickets, departments: [], departmentName: (c) => c, problemLabel: catalog.label, staff: [person(1, "A", false), person(2, "B", true), person(3, "C", false)] }).at(-1)!;
    expect(teams.sheet).toBe("Équipes");
    expect(teams.data[1].map((c) => (c as { value: unknown }).value)).toEqual(["SECURITY", "B", 2, 3]);
  });

  it("writes an Excel file", async () => {
    const file = await writeExcelFile(sheets).toBuffer();
    expect(file.subarray(0, 2).toString()).toBe("PK");
  });
});
