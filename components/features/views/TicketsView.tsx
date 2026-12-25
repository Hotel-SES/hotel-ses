"use client";

import { memo, useMemo, useState, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { Reclamation } from "@/utils/roomsData";
import { EmptyState, PageStack } from "@/components/features/Panel";
import { CardGrid, Lines, Section, ShowMore } from "@/components/features/PageParts";
import { RequestCard } from "@/components/features/RequestCard";
import { RequestLine } from "@/components/features/RequestLine";
import { SearchAndFilters, SearchInput, SelectField } from "@/components/features/Filters";
import { byUrgency, isOpenTicket, DATE_RANGES, inDateRange, matchesTicketQuery, TICKET_STATUS_OPTIONS, type DateRange, type TicketStatusFilter } from "@/lib/tickets";
import { useRouter } from "next/navigation";
import { ALL_KINDS, countOpenByKind, KIND_ORDER, kindWords, REQUEST_KINDS, requestKind, type RequestKind } from "@/lib/request-kinds";
import { SelectionBar } from "@/components/ui/selection-bar";
import { TabBar } from "@/components/ui/tab-bar";
import { useUrlFilters } from "@/hooks/useUrlFilters";
import { useProblems, useServices } from "@/components/app/HotelLists";
import { hotelDay } from "@/lib/analytics";
import { formatDay } from "@/lib/calendar";
import { countProblems, problemKey } from "@/lib/problems";

// `problem` (a problemKey), `from` and `to` (hotel days) come from the links of /analytics.
const REQUEST_FILTERS = { q: "", service: "ALL", status: "ALL", range: "ALL", problem: "", from: "", to: "" };

/** How many resolved requests a page of the list adds. */
const PAGE = 25;

/**
 * The requests of one type, with a tab to each of the three pages; without `kind`, all of
 * them. What is open first, as cards by urgency, then the last resolved as lines. A link
 * from /analytics adds a problem and its dates, shown as one line with « Tout afficher ».
 */
export const TicketsView = memo(function TicketsView({
  kind,
  tickets,
  departments,
  departmentName: nameProp,
  onOpenTicket,
  bulkActions,
}: {
  kind?: RequestKind;
  tickets: readonly Reclamation[];
  /** Buttons for the selected requests (take, resolve); given, « Sélectionner » ticks open requests. Must be stable. */
  bulkActions?: (ids: number[], clear: () => void) => ReactNode;
  /** Department codes to list even with no tickets. */
  departments?: readonly string[];
  /** Label for a department code. Must be stable. */
  departmentName?: (code: string) => string;
  /** A tap opens the request (its detail page or modal). Must be stable. */
  onOpenTicket: (ticket: Reclamation) => void;
}) {
  const problems = useProblems();
  // the hotel's service names (« Configuration ») unless the page gives its own
  const services = useServices();
  const departmentName = nameProp ?? services.name;
  // Filters live in the URL (`/requests?status=OPEN&service=TECHNICAL`): refresh, Back and links keep them.
  const [filters, setFilters] = useUrlFilters(REQUEST_FILTERS);
  const router = useRouter();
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

  const ofKind = useMemo(() => (kind ? tickets.filter((t) => requestKind(t.department) === kind) : tickets), [tickets, kind]);
  const kindTabs = useMemo(() => {
    const counts = countOpenByKind(tickets);
    return KIND_ORDER.map((k) => ({ id: k, label: REQUEST_KINDS[k].plural, badge: counts[k] }));
  }, [tickets]);

  const departmentOptions = useMemo(() => {
    const counts = new Map<string, number>();
    for (const t of ofKind) if (t.department) counts.set(t.department, (counts.get(t.department) ?? 0) + 1);
    for (const code of departments ?? []) if (!counts.has(code) && (!kind || requestKind(code) === kind)) counts.set(code, 0);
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

  const open = useMemo(() => filtered.filter(isOpenTicket).sort(byUrgency), [filtered]);
  const resolved = useMemo(() => filtered.filter((t) => !isOpenTicket(t)).sort((a, b) => (b.resolved_at ?? "").localeCompare(a.resolved_at ?? "")), [filtered]);
  const [shown, setShown] = useState(PAGE);
  /** The ticked requests while selecting, else null. */
  const [picked, setPicked] = useState<ReadonlySet<number> | null>(null);
  const toggle = (t: Reclamation) =>
    setPicked((prev) => {
      const next = new Set(prev);
      if (!next.delete(t.id)) next.add(t.id);
      return next;
    });
  // requests resolved or filtered out meanwhile are not counted or sent
  const chosen = open.filter((t) => picked?.has(t.id)).map((t) => t.id);
  const person = (t: Reclamation) => [!kind && kindWords(t.department).label, t.assigned_to?.full_name ?? "À prendre"].filter(Boolean).join(" · ");

  return (
    <PageStack>
      <div className="flex flex-col gap-3">
        <TabBar label={ALL_KINDS} tabs={kindTabs} value={kind} onChange={(k) => router.push(REQUEST_KINDS[k].path)} />
        <SearchAndFilters
          active={[department, status, range].filter((f) => f !== "ALL").length}
          search={<SearchInput label="Rechercher par chambre, problème ou personne assignée" placeholder="Chambre, problème, personne" value={query} onChange={setQuery} />}
        >
          {(!kind || kind === "complaint") && <SelectField label="Service" value={department} onChange={setDepartment} options={departmentOptions} />}
          <SelectField label="Statut" value={status} onChange={setStatus} options={TICKET_STATUS_OPTIONS} />
          <SelectField<DateRange> label="Période" value={range} onChange={setRange} options={DATE_RANGES} />
        </SearchAndFilters>
        {narrowed && (
          <p className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-border bg-surface-raised px-3 py-2 text-sm">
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
      </div>

      {filtered.length === 0 && <EmptyState title="Rien à afficher" description="Rien ne correspond à ces filtres." />}
      {open.length > 0 && (
        <Section
          title="Ouvertes"
          count={open.length}
          action={
            bulkActions &&
            (picked ? (
              <>
                <Button variant="outline" size="sm" onClick={() => setPicked(chosen.length === open.length ? new Set() : new Set(open.map((t) => t.id)))}>
                  {chosen.length === open.length ? "Tout désélectionner" : "Tout sélectionner"}
                </Button>
                <Button variant="secondary" size="sm" onClick={() => setPicked(null)}>
                  Terminé
                </Button>
              </>
            ) : (
              open.length > 1 && (
                <Button variant="ghost" size="sm" onClick={() => setPicked(new Set())}>
                  Sélectionner
                </Button>
              )
            ))
          }
        >
          <CardGrid>
            {open.map((t) => (
              <RequestCard key={t.id} ticket={t} onOpen={picked ? toggle : onOpenTicket} person={person(t)} pressed={picked ? picked.has(t.id) : undefined} />
            ))}
          </CardGrid>
        </Section>
      )}
      {resolved.length > 0 && (
        <Section title="Résolues" count={resolved.length}>
          <Lines>
            {resolved.slice(0, shown).map((t) => (
              <RequestLine key={t.id} ticket={t} onOpen={onOpenTicket} showKind={!kind} />
            ))}
          </Lines>
          <ShowMore left={resolved.length - shown} onClick={() => setShown((n) => n + PAGE)} />
        </Section>
      )}
      {picked && bulkActions && (
        <SelectionBar count={chosen.length} noun={["choisie", "choisies"]} onClear={() => setPicked(new Set())}>
          {bulkActions(chosen, () => setPicked(null))}
        </SelectionBar>
      )}
    </PageStack>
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
