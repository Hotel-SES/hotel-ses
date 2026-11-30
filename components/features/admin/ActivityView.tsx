"use client";

import { memo, useMemo } from "react";
import Link from "next/link";
import { ScrollText } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { DataTable, type DataTableColumn } from "@/components/ui/data-table";
import { FilterBar, SearchInput, SelectField } from "@/components/features/Filters";
import { EmptyState, Panel } from "@/components/features/Panel";
import { useUrlFilters } from "@/hooks/useUrlFilters";
import { ACTIVITY_ENTITY_LABEL, activityLabel } from "@/lib/activity";
import { avatarSrc } from "@/lib/avatar";
import { formatDateTime } from "@/lib/datetime";
import { plural } from "@/lib/format";

/** A line of the log, ready to show (built by the page). */
export interface ActivityRow {
  id: number;
  occurred_at: string;
  actor_staff_id: number | null;
  /** The actor's username today, for their avatar (empty once the account is gone). */
  actor_username: string | null;
  actor_name: string;
  on_behalf_of_name: string | null;
  action: string;
  entity: string;
  subject: { text: string; href?: string };
  detail: string;
}

/** In the URL (/admin/activity?q=…&about=…): kept on refresh, Back and shared links. */
const ACTIVITY_FILTERS = { q: "", about: "ALL" };

const ABOUT_FILTER = [{ value: "ALL", label: "Toutes les rubriques" }, ...Object.entries(ACTIVITY_ENTITY_LABEL).map(([value, label]) => ({ value, label }))];

/** The activity log: most recent first, searchable by person, action or subject. */
export const ActivityView = memo(function ActivityView({ rows, limit }: { rows: readonly ActivityRow[]; limit: number }) {
  const [filters, setFilters] = useUrlFilters(ACTIVITY_FILTERS);
  const shown = useMemo(() => {
    const q = filters.q.trim().toLocaleLowerCase("fr");
    return rows.filter(
      (r) =>
        (filters.about === "ALL" || r.entity === filters.about) &&
        (!q || [r.actor_name, r.on_behalf_of_name ?? "", activityLabel(r.action), r.subject.text, r.detail].some((value) => value.toLocaleLowerCase("fr").includes(q)))
    );
  }, [rows, filters.q, filters.about]);

  const columns = useMemo<DataTableColumn<ActivityRow>[]>(
    () => [
      {
        key: "actor_name",
        header: "Qui",
        primary: true,
        minWidth: 12,
        grow: 1.4,
        cell: (r) => (
          <span className="flex min-w-0 items-center gap-2.5">
            <Avatar src={avatarSrc({ username: r.actor_username, staffId: r.actor_staff_id })} name={r.actor_name} />
            <span className="min-w-0">
              <span className="block truncate font-medium text-fg">{r.actor_name}</span>
              {r.on_behalf_of_name && <span className="block truncate text-xs text-fg-muted">pour le compte de {r.on_behalf_of_name}</span>}
            </span>
          </span>
        ),
      },
      {
        key: "occurred_at",
        header: "Date",
        minWidth: 9.5,
        accessor: (r) => new Date(r.occurred_at).getTime(),
        cell: (r) => <span className="whitespace-nowrap text-fg-secondary">{formatDateTime(r.occurred_at)}</span>,
      },
      {
        key: "action",
        header: "Action",
        minWidth: 12,
        grow: 1.4,
        accessor: (r) => activityLabel(r.action),
        cell: (r) => (
          <span className="block min-w-0">
            <span className="block truncate text-fg">{activityLabel(r.action)}</span>
            {r.detail && <span className="block truncate text-xs text-fg-muted">{r.detail}</span>}
          </span>
        ),
      },
      {
        key: "subject",
        header: "Sur quoi",
        minWidth: 9,
        priority: 2,
        accessor: (r) => r.subject.text,
        cell: (r) =>
          r.subject.href ? (
            <Link href={r.subject.href} className="focus-ring rounded text-fg underline underline-offset-2 hover:text-brand">
              {r.subject.text}
            </Link>
          ) : (
            <span className="block truncate text-fg-secondary">{r.subject.text}</span>
          ),
      },
    ],
    []
  );

  return (
    <Panel
      title="Journal d’activité"
      description={
        rows.length >= limit
          ? `Les ${limit} actions les plus récentes. Une ligne ne peut être ni modifiée ni supprimée.`
          : `${shown.length} sur ${plural(rows.length, "action")}. Une ligne ne peut être ni modifiée ni supprimée.`
      }
      icon={<ScrollText />}
    >
      <FilterBar className="mb-4">
        <SearchInput label="Rechercher dans le journal" placeholder="Personne, action, chambre…" value={filters.q} onChange={(q) => setFilters({ q })} />
        <SelectField label="Rubrique" value={filters.about} onChange={(about) => setFilters({ about })} options={ABOUT_FILTER} />
      </FilterBar>
      <DataTable<ActivityRow>
        rows={shown as ActivityRow[]}
        columns={columns}
        getRowLabel={(r) => `${r.actor_name}, ${activityLabel(r.action)}`}
        selectable={false}
        searchable={false}
        maxHeight={null}
        defaultSort={{ key: "occurred_at", dir: "desc" }}
        pageSize={50}
        density="compact"
        emptyState={<EmptyState icon={<ScrollText />} title="Aucune action" description="Les actions faites dans l’application s’inscrivent ici au fur et à mesure." />}
        ariaLabel="Journal d’activité"
      />
    </Panel>
  );
});
