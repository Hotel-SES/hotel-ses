"use client";

import type { TicketActionsRender } from "@/components/features/TicketActions";
import { memo, useMemo, type ReactNode } from "react";
import { ClipboardList, ConciergeBell, Layers, MessageSquareWarning, Wrench, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Reclamation } from "@/utils/roomsData";
import { Panel } from "@/components/features/Panel";
import { FilterBar, SearchInput, SelectField } from "@/components/features/Filters";
import { TicketTable } from "@/components/features/TicketTable";
import { countOpenTickets, DATE_RANGES, inDateRange, matchesTicketQuery, TICKET_STATUS_OPTIONS, type DateRange, type TicketStatusFilter } from "@/lib/tickets";
import { plural } from "@/lib/format";
import { KIND_ORDER, REQUEST_KINDS, requestKind, type RequestKind } from "@/lib/request-kinds";
import { TabBar } from "@/components/ui/tab-bar";
import { useUrlFilters } from "@/hooks/useUrlFilters";
import { useProblems, useServices } from "@/components/app/HotelLists";
import { hotelDay } from "@/lib/analytics";
import { formatDay } from "@/lib/calendar";
import { countProblems, problemKey } from "@/lib/problems";

// `problem` (a problemKey), `from` and `to` (hotel days) come from the links of /analytics.
const REQUEST_FILTERS = { type: "ALL", q: "", service: "ALL", status: "ALL", range: "ALL", problem: "", from: "", to: "" };

const KIND_ICON: Record<RequestKind, ReactNode> = { complaint: <MessageSquareWarning aria-hidden />, intervention: <Wrench aria-hidden />, demand: <ConciergeBell aria-hidden /> };

/**
 * The requests list: one tab per type (réclamation, intervention, demande), then service (with counts), status and date-range filters and the
 * text search, in one toolbar over `TicketTable`. A link from /analytics adds a problem
 * and its dates, shown as one line with « Tout afficher ».
 */
export const TicketsView = memo(function TicketsView({
  tickets,
  actions,
  departments,
  departmentName: nameProp,
  onOpenTicket,
  canEdit = false,
  bulkActions,
}: {
  tickets: readonly Reclamation[];
  /** Per-ticket buttons (see `useTicketActions`); omit for a read-only list. */
  actions?: TicketActionsRender;
  /** Buttons for the selected requests (take, resolve); given, rows can be selected. Must be stable. */
  bulkActions?: (ids: number[], clear: () => void) => ReactNode;
  /** Department codes to list even with no tickets. */
  departments?: readonly string[];
  /** Label for a department code. Must be stable. */
  departmentName?: (code: string) => string;
  /** Row click opens the request (its detail page or modal). Must be stable. */
  onOpenTicket?: (ticket: Reclamation) => void;
  /** Adds the pencil (edit) button to each row; the detail is then editable. */
  canEdit?: boolean;
}) {
  const problems = useProblems();
  // the hotel's service names (« Configuration ») unless the page gives its own
  const services = useServices();
  const departmentName = nameProp ?? services.name;
  // Filters live in the URL (`/requests?status=OPEN&service=TECHNICAL`): refresh, Back and links keep them.
  const [filters, setFilters] = useUrlFilters(REQUEST_FILTERS);
  const kind: RequestKind | "ALL" = KIND_ORDER.find((k) => k === filters.type) ?? "ALL";
  const words = kind === "ALL" ? { plural: "Requêtes", one: "requête" } : REQUEST_KINDS[kind];
  const department = filters.service;
  const setDepartment = (value: string) => setFilters({ service: value });
  const status = filters.status as TicketStatusFilter;
  const setStatus = (value: TicketStatusFilter) => setFilters({ status: value });
  const range = filters.range as DateRange;
  const setRange = (value: DateRange) => setFilters({ range: value });
  const query = filters.q;
  const setQuery = (value: string) => setFilters({ q: value });
  const { problem, from, to } = filters;
  const narrowed = Boolean(problem || from || to);

  const ofKind = useMemo(() => (kind === "ALL" ? tickets : tickets.filter((t) => requestKind(t.department) === kind)), [tickets, kind]);
  const openCount = useMemo(() => countOpenTickets(ofKind), [ofKind]);
  const kindTabs = useMemo(
    () => [
      { id: "ALL" as const, label: "Toutes", icon: <Layers aria-hidden /> },
      ...KIND_ORDER.map((k) => ({ id: k, label: REQUEST_KINDS[k].plural, icon: KIND_ICON[k], badge: countOpenTickets(tickets.filter((t) => requestKind(t.department) === k)) })),
    ],
    [tickets]
  );

  const departmentOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of ofKind) if (t.department) counts.set(t.department, (counts.get(t.department) ?? 0) + 1);
    for (const code of departments ?? []) if (!counts.has(code) && (kind === "ALL" || requestKind(code) === kind)) counts.set(code, 0);
    return [
      { value: "ALL", label: `Tous les services (${ofKind.length})` },
      ...[...counts.entries()]
        .map(([code, n]) => ({ value: code, name: departmentName(code), n }))
        .sort((a, b) => a.name.localeCompare(b.name))
        .map((d) => ({ value: d.value, label: `${d.name} (${d.n})` })),
    ];
  }, [ofKind, kind, departments, departmentName]);

  const filtered = useMemo(() => {
    const now = Date.now();
    return ofKind.filter(
      (t) =>
        (department === "ALL" || t.department === department) &&
        (status === "ALL" || t.status === status) &&
        inDateRange(t, range, now) &&
        (!problem || problemKey(t) === problem) &&
        inDays(t, from, to) &&
        matchesTicketQuery(t, query, problems.label(t), departmentName)
    );
  }, [ofKind, department, status, range, problem, from, to, query, problems, departmentName]);

  // the problem as the requests name it (« Autre · … » spelled as last written)
  const problemName = useMemo(() => {
    if (!problem) return "";
    const seen = countProblems(tickets.filter((t) => problemKey(t) === problem))[0];
    return seen ? problems.label(seen) : problem;
  }, [tickets, problem, problems]);

  return (
    <Panel title={words.plural} description={`${plural(filtered.length, words.one)} · ${plural(openCount, "ouverte")}`} icon={<ClipboardList />}>
      <TabBar label="Type de requête" tabs={kindTabs} value={kind} onChange={(type) => setFilters({ type, service: "ALL" })} className="mb-4" />
      <FilterBar className="mb-4">
        <SearchInput label="Rechercher une requête par chambre, problème ou personne assignée" placeholder="Rechercher une requête" value={query} onChange={setQuery} />
        {(kind === "ALL" || kind === "complaint") && <SelectField label="Service" value={department} onChange={setDepartment} options={departmentOptions} />}
        <SelectField label="Statut" value={status} onChange={setStatus} options={TICKET_STATUS_OPTIONS} />
        <SelectField<DateRange> label="Période" value={range} onChange={setRange} options={DATE_RANGES} />
      </FilterBar>
      {narrowed && (
        <p className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-border bg-surface-raised px-3 py-2 text-sm">
          <span className="min-w-0 flex-1">
            {problem && (
              <>
                Problème : <strong className="font-medium">{problemName}</strong>
              </>
            )}
            {problem && (from || to) && " · "}
            {(from || to) && <span className="text-fg-secondary">{daysLabel(from, to)}</span>}
          </span>
          <Button size="sm" variant="ghost" onClick={() => setFilters({ problem: "", from: "", to: "" })} leftIcon={<X className="size-4" aria-hidden />}>
            Tout afficher
          </Button>
        </p>
      )}
      <TicketTable tickets={filtered} actions={actions} onRowClick={onOpenTicket} onEdit={canEdit ? onOpenTicket : undefined} bulkActions={bulkActions} />
    </Panel>
  );
});

/** Received between two hotel days (either may be empty: open-ended). */
function inDays(ticket: Pick<Reclamation, "created_at">, from: string, to: string): boolean {
  if (!from && !to) return true;
  if (!ticket.created_at) return false;
  const day = hotelDay(ticket.created_at);
  return (!from || day >= from) && (!to || day <= to);
}

function daysLabel(from: string, to: string): string {
  if (from && to) return from === to ? `le ${formatDay(from)}` : `du ${formatDay(from)} au ${formatDay(to)}`;
  return from ? `depuis le ${formatDay(from)}` : `jusqu’au ${formatDay(to)}`;
}
