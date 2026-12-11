"use client";

import type { TicketActionsRender } from "@/components/features/TicketActions";
import { memo, useMemo, useState, type ReactNode } from "react";
import { ClipboardList, Pencil } from "lucide-react";
import { DataTable, DataTableActions, ROW_ICON_BUTTON, type DataTableColumn } from "@/components/ui/data-table";
import { Button } from "@/components/ui/button";
import type { Reclamation } from "@/utils/roomsData";
import { categoryIcon, departmentIcon } from "@/lib/icons";
import { formatIncidentDate } from "@/lib/format";
import { useProblems, useServices } from "@/components/app/HotelLists";
import { TICKET_PRIORITY, TICKET_STATUS } from "@/lib/tickets";
import { EmptyState } from "./Panel";
import { PriorityBadge, TicketStatusBadge } from "./StatusBadges";
import { DeadlineBadge } from "./DeadlineBadge";


/**
 * Ticket list shared by every portal: sortable table on wide screens,
 * the phone list below 640px (easyui DataTable). Role-specific buttons go in
 * `actions`.
 */
export const TicketTable = memo(function TicketTable({
  tickets,
  actions,
  onRowClick,
  onEdit,
  pageSize = 25,
  emptyTitle = "Aucune demande",
  emptyDescription = "Aucune demande ne correspond à ces filtres.",
  ariaLabel = "Demandes",
  bulkActions,
}: {
  tickets: readonly Reclamation[];
  actions?: TicketActionsRender;
  onRowClick?: (ticket: Reclamation) => void;
  /** Adds the pencil (edit) button to each row. */
  onEdit?: (ticket: Reclamation) => void;
  pageSize?: number;
  emptyTitle?: string;
  emptyDescription?: string;
  ariaLabel?: string;
  /** Buttons for the selected requests (`clear`: empty the selection once acted on); given, the rows get check boxes. */
  bulkActions?: (ids: number[], clear: () => void) => ReactNode;
}) {
  const [selected, setSelected] = useState<number[]>([]);
  const problems = useProblems();
  const serviceName = useServices().name;
  const columns = useMemo<DataTableColumn<Reclamation>[]>(() => {
    const cols: DataTableColumn<Reclamation>[] = [
      {
        key: "category",
        header: "Problème",
        primary: true,
        minWidth: 11,
        grow: 2.2,
        accessor: (t) => problems.label(t),
        cell: (t) => {
          const Icon = categoryIcon(t.category);
          return (
            <span className="flex min-w-0 items-start gap-2.5">
              <span className="mt-0.5 grid size-7 shrink-0 place-items-center rounded-md bg-surface-hover text-fg-muted">
                <Icon className="size-4" aria-hidden />
              </span>
              <span className="min-w-0">
                <span className="block truncate font-medium text-fg">{problems.label(t)}</span>
                {t.description && <span className="block truncate text-xs text-fg-muted">{t.description}</span>}
              </span>
            </span>
          );
        },
      },
      {
        key: "room",
        header: "Chambre",
        minWidth: 6, // « Chambre » header + sort icon
        grow: 0.6,
        accessor: (t) => Number(t.room?.room_number ?? t.room_id),
        cell: (t) => <span className="font-medium tabular-nums">{t.room?.room_number ?? t.room_id}</span>,
      },
      {
        key: "department",
        header: "Service",
        minWidth: 8,
        grow: 1.1,
        priority: 3,
        accessor: (t) => serviceName(t.department),
        cell: (t) => {
          const Icon = departmentIcon(t.department);
          return (
            <span className="inline-flex min-w-0 max-w-full items-center gap-1.5 text-fg-secondary">
              <Icon className="size-4 shrink-0 text-fg-muted" aria-hidden />
              <span className="min-w-0 truncate">{serviceName(t.department)}</span>
            </span>
          );
        },
      },
      {
        key: "priority",
        header: "Priorité",
        minWidth: 7, // « Urgente » badge + cell padding
        grow: 0.7,
        priority: 2,
        accessor: (t) => TICKET_PRIORITY[t.priority]?.order ?? 9,
        cell: (t) => <PriorityBadge priority={t.priority} />,
      },
      {
        key: "status",
        header: "Statut",
        minWidth: 9, // « Prise en charge » badge with dot + padding
        grow: 0.8,
        accessor: (t) => TICKET_STATUS[t.status]?.order ?? 9,
        cell: (t) => (
          <span className="flex flex-col items-start gap-1">
            <TicketStatusBadge status={t.status} />
            <DeadlineBadge ticket={t} />
          </span>
        ),
      },
      {
        key: "created_at",
        header: "Signalée",
        minWidth: 8,
        priority: 4,
        accessor: (t) => (t.created_at ? new Date(t.created_at).getTime() : 0),
        // Date with the assignee underneath: one column instead of two keeps the
        // Issue column readable next to the sidebar on laptop widths.
        cell: (t) => {
          const d = formatIncidentDate(t.created_at);
          return (
            <span className="flex min-w-0 flex-col">
              <span title={d.full} className="whitespace-nowrap text-fg-secondary">
                {d.relative}
              </span>
              <span className="truncate text-xs text-fg-muted">{t.assigned_to?.full_name ?? "Non assignée"}</span>
            </span>
          );
        },
      },
    ];
    // Same row-action format as every table: labelled small buttons, then the pencil.
    // Minimum width from what this portal can show (measured, small buttons at 12px).
    if (actions || onEdit) {
      const buttons = actions?.maxButtons ?? 0;
      cols.push({
        key: "actions",
        header: "Actions",
        sortable: false,
        align: "right",
        minWidth: [0, 6, 13.5][buttons] + (onEdit ? 2.75 : 0) + 1.5,
        grow: buttons > 1 ? 1.4 : 0.8,
        fullWidthOnMobile: true,
        mobileLabel: "",
        accessor: () => "",
        cell: (t) => {
          const node = actions?.(t);
          if (!node && !onEdit) return null;
          return (
            <DataTableActions>
              {node}
              {onEdit && (
                <Button variant="ghost" size={ROW_ICON_BUTTON} className="flex-none" title="Modifier la demande" aria-label={`Modifier la demande ${t.id}`} onClick={() => onEdit(t)}>
                  <Pencil className="size-3.5" aria-hidden />
                </Button>
              )}
            </DataTableActions>
          );
        },
      });
    }
    return cols;
  }, [actions, onEdit, problems, serviceName]);

  return (
    <DataTable<Reclamation>
      rows={tickets as Reclamation[]}
      columns={columns}
      getRowLabel={(t) => `Demande ${t.id}, chambre ${t.room?.room_number ?? t.room_id}, ${problems.label(t)}`}
      searchable={false}
      selectable={Boolean(bulkActions)}
      selected={selected}
      onSelectionChange={(ids) => setSelected(ids as number[])}
      bulkActions={bulkActions ? (ids) => bulkActions(ids as number[], () => setSelected([])) : undefined}
      maxHeight={null}
      defaultSort={{ key: "created_at", dir: "desc" }}
      pageSize={pageSize}
      density="comfortable"
      onRowClick={onRowClick}
      emptyState={<EmptyState icon={<ClipboardList />} title={emptyTitle} description={emptyDescription} />}
      ariaLabel={ariaLabel}
    />
  );
});
