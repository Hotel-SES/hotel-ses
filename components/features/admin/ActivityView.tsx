"use client";

import { memo, useMemo, useState } from "react";
import { ScrollText } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { SearchAndFilters, SearchInput, SelectField } from "@/components/features/Filters";
import { Line, Lines, Section, ShowMore } from "@/components/features/PageParts";
import { EmptyState, PageStack } from "@/components/features/Panel";
import { useUrlFilters } from "@/hooks/useUrlFilters";
import { ACTIVITY_ENTITY_LABEL, activityEntity, activityPhrase } from "@/lib/activity";
import { hotelDay } from "@/lib/analytics";
import { avatarSrc } from "@/lib/avatar";
import { formatDayTitle } from "@/lib/calendar";
import { formatTime } from "@/lib/datetime";
import { matchesWords } from "@/lib/search";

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
  subject: { text: string; href?: string };
  detail: string;
}

/** In the URL (/admin/activity?q=…&about=…): kept on refresh, Back and shared links. */
const ACTIVITY_FILTERS = { q: "", about: "ALL" };

const ABOUT_FILTER = [{ value: "ALL", label: "Toutes les rubriques" }, ...Object.entries(ACTIVITY_ENTITY_LABEL).map(([value, label]) => ({ value, label }))];

/** Lines shown at first, and added by « Afficher plus ». */
const PAGE = 50;

/** The activity log by day, most recent first, searchable by person, action or subject. */
export const ActivityView = memo(function ActivityView({ rows }: { rows: readonly ActivityRow[] }) {
  const [filters, setFilters] = useUrlFilters(ACTIVITY_FILTERS);
  const [limit, setLimit] = useState(PAGE);
  const found = useMemo(() => {
    const q = filters.q.trim();
    return rows.filter(
      (r) =>
        (filters.about === "ALL" || activityEntity(r.action) === filters.about) &&
        (!q || matchesWords([r.actor_name, r.on_behalf_of_name ?? "", activityPhrase(r.action, r.subject.text), r.detail].join(" "), q))
    );
  }, [rows, filters.q, filters.about]);
  const days = useMemo(() => {
    const byDay = new Map<string, ActivityRow[]>();
    for (const r of found.slice(0, limit)) {
      const day = hotelDay(r.occurred_at);
      byDay.set(day, [...(byDay.get(day) ?? []), r]);
    }
    return [...byDay];
  }, [found, limit]);

  return (
    <PageStack>
      <SearchAndFilters
        active={filters.about === "ALL" ? 0 : 1}
        search={<SearchInput label="Rechercher dans le journal" placeholder="Personne, action, chambre" value={filters.q} onChange={(q) => setFilters({ q })} />}
      >
        <SelectField label="Rubrique" value={filters.about} onChange={(about) => setFilters({ about })} options={ABOUT_FILTER} />
      </SearchAndFilters>
      {days.length === 0 && <EmptyState icon={<ScrollText />} title="Aucune action à afficher" />}
      {days.map(([day, lines]) => (
        <Section key={day} title={formatDayTitle(day)}>
          <Lines>
            {lines.map((r) => (
              <Line
                key={r.id}
                href={r.subject.href}
                lead={<Avatar src={avatarSrc({ username: r.actor_username, staffId: r.actor_staff_id })} name={r.actor_name} size="md" />}
                title={r.actor_name}
                detail={
                  <>
                    {activityPhrase(r.action, r.subject.text)}
                    {r.on_behalf_of_name && ` pour le compte de ${r.on_behalf_of_name}`}
                    {r.detail && <span className="block text-xs">{r.detail}</span>}
                  </>
                }
                trailing={<span className="shrink-0 text-sm tabular-nums text-fg-muted">{formatTime(r.occurred_at)}</span>}
              />
            ))}
          </Lines>
        </Section>
      ))}
      <ShowMore left={found.length - limit} onClick={() => setLimit((n) => n + PAGE)} />
    </PageStack>
  );
});
