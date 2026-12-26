import type { SheetData, Value } from "write-excel-file/browser";
import type { Reclamation, Staff } from "@/utils/roomsData";
import { chefOf, headcountByDepartment } from "@/components/features/hr/staff";
import type { DepartmentRow } from "@/lib/analytics";
import { hotelParts } from "@/lib/datetime";
import { kindWords } from "@/lib/request-kinds";
import { TICKET_PRIORITY, TICKET_STATUS, resolutionMs } from "@/lib/tickets";
import { countProblems, type ProblemSubject } from "@/lib/problems";

/** The requests of a period as an Excel workbook: its sheets, ready for write-excel-file. */

const TECHNICAL = "TECHNICAL";
const DATE_FORMAT = "dd/mm/yyyy hh:mm";
const HOURS_FORMAT = "0.00";
const HEADER = { fontWeight: "bold", backgroundColor: "#E5E7EB" } as const;

interface Column<T> {
  header: string;
  width: number;
  value: (row: T) => Value | null | undefined;
  format?: string;
}

export interface WorkbookSheet {
  sheet: string;
  data: SheetData;
  columns: { width: number }[];
  stickyRowsCount: number;
  autoFilter: { from: { row: number; column: number }; to: { row: number; column: number } };
}

/** Excel dates carry no time zone: the hotel's wall time goes in as if it were UTC. */
function excelDate(instant?: string | null): Date | null {
  if (!instant) return null;
  const w = hotelParts(instant);
  return new Date(Date.UTC(w.year, w.month - 1, w.day, w.hour, w.minute));
}

const hours = (ms: number | null) => (ms === null ? null : Math.round(ms / 36_000) / 100);

/** From « Prendre en charge » to « Résolue », in ms; null when either is missing. */
function handlingMs(t: Reclamation): number | null {
  if (t.status !== "RESOLVED" || !t.acknowledged_at || !t.resolved_at) return null;
  const ms = Date.parse(t.resolved_at) - Date.parse(t.acknowledged_at);
  return ms >= 0 ? ms : null;
}

function sheet<T>(name: string, rows: readonly T[], columns: readonly Column<T>[]): WorkbookSheet {
  return {
    sheet: name,
    data: [
      columns.map((c) => ({ value: c.header, ...HEADER })),
      ...rows.map((row) =>
        columns.map((c) => {
          const value = c.value(row);
          if (value === null || value === undefined || value === "") return null;
          return c.format ? { value, format: c.format } : { value };
        })
      ),
    ],
    columns: columns.map((c) => ({ width: c.width })),
    stickyRowsCount: 1,
    autoFilter: { from: { row: 1, column: 1 }, to: { row: rows.length + 1, column: columns.length } },
  };
}

export function requestsWorkbook({
  tickets,
  departments,
  departmentName,
  problemLabel,
  staff,
}: {
  /** The requests received over the period. */
  tickets: readonly Reclamation[];
  departments: readonly DepartmentRow[];
  departmentName: (code: string) => string;
  problemLabel: (subject: ProblemSubject) => string;
  /** Given to those who may see the headcount: adds the « Équipes » sheet. */
  staff?: readonly Staff[];
}): WorkbookSheet[] {
  const requestColumns: Column<Reclamation>[] = [
    { header: "N°", width: 8, value: (t) => t.id },
    { header: "Chambre", width: 11, value: (t) => t.room?.room_number },
    { header: "Type", width: 14, value: (t) => kindWords(t.department).label },
    { header: "Source", width: 13, value: (t) => (t.source === "review" ? "Avis client" : null) },
    { header: "Service", width: 22, value: (t) => departmentName(t.department) },
    { header: "Problème", width: 34, value: problemLabel },
    { header: "Détails", width: 44, value: (t) => t.description },
    { header: "Ce qui a été fait", width: 44, value: (t) => t.resolution_note },
    { header: "Priorité", width: 11, value: (t) => TICKET_PRIORITY[t.priority].label },
    { header: "Statut", width: 16, value: (t) => TICKET_STATUS[t.status].label },
    { header: "Reçue le", width: 18, value: (t) => excelDate(t.created_at), format: DATE_FORMAT },
    { header: "Prise en charge le", width: 20, value: (t) => excelDate(t.acknowledged_at), format: DATE_FORMAT },
    { header: "Résolue le", width: 18, value: (t) => excelDate(t.resolved_at), format: DATE_FORMAT },
    { header: "Délai de résolution (h)", width: 24, value: (t) => hours(resolutionMs(t)), format: HOURS_FORMAT },
    { header: "Prise en charge → résolution (h)", width: 34, value: (t) => hours(handlingMs(t)), format: HOURS_FORMAT },
    { header: "Signalée par", width: 24, value: (t) => t.created_by?.full_name },
    { header: "Confiée à", width: 24, value: (t) => t.assigned_to?.full_name },
    { header: "Résolue par", width: 24, value: (t) => t.resolved_by?.full_name },
  ];

  return [
    sheet("Requêtes", tickets, requestColumns),
    sheet(
      "Maintenance",
      tickets.filter((t) => t.department === TECHNICAL),
      requestColumns.filter((c) => c.header !== "Service" && c.header !== "Type")
    ),
    sheet("Problèmes", countProblems(tickets), [
      { header: "Problème", width: 40, value: problemLabel },
      { header: "Services", width: 40, value: (p) => p.departments.map(departmentName).join(", ") },
      { header: "Requêtes", width: 12, value: (p) => p.count },
    ]),
    sheet("Services", departments, [
      { header: "Service", width: 28, value: (d) => departmentName(d.department) },
      { header: "Reçues", width: 10, value: (d) => d.received },
      { header: "Période précédente", width: 20, value: (d) => d.previous },
      { header: "Résolues", width: 11, value: (d) => d.resolved },
      { header: "Délai moyen de résolution (h)", width: 30, value: (d) => (d.avgResolutionMinutes === null ? null : hours(d.avgResolutionMinutes * 60_000)), format: HOURS_FORMAT },
    ]),
    ...(staff
      ? [
          sheet(
            "Équipes",
            headcountByDepartment(staff, (code) => code).map(({ label: code, values }) => ({ code, chef: chefOf(staff, code)?.full_name, total: values.onShift + values.offShift })),
            [
              { header: "Service", width: 28, value: (t) => departmentName(t.code) },
              { header: "Chef de service", width: 28, value: (t) => t.chef },
              { header: "Employés (hors chef)", width: 22, value: (t) => t.total - (t.chef ? 1 : 0) },
              { header: "Effectif total", width: 16, value: (t) => t.total },
            ]
          ),
        ]
      : []),
  ];
}
