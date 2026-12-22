"use client";

import { useMemo } from "react";
import { UsersRound } from "lucide-react";
import type { Staff } from "@/utils/roomsData";
import { Panel } from "@/components/features/Panel";
import { useServices } from "@/components/app/HotelLists";
import { plural } from "@/lib/format";
import { chefOf, staffDepartment } from "./staff";

/** Each service with its chef and how many people work under them. */
export function ServiceTeams({ staff }: { staff: readonly Staff[] }) {
  const services = useServices();
  const teams = useMemo(
    () =>
      services
        .staffOptions()
        .map(({ value, label }) => {
          const chef = chefOf(staff, value);
          return { code: value, label, chef, others: staff.filter((s) => staffDepartment(s) === value && s.id !== chef?.id).length };
        })
        .filter((t) => t.chef || t.others > 0),
    [staff, services]
  );

  return (
    <Panel title="Chefs de service" description="Un seul chef par service" icon={<UsersRound />}>
      <ul className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        {teams.map((t) => (
          <li key={t.code} className="min-w-0 rounded-lg border border-border px-3 py-2">
            <p className="truncate text-xs text-fg-muted">
              {t.label} · {t.chef ? "1 chef + " : ""}
              {plural(t.others, "employé")}
            </p>
            <p className={t.chef ? "truncate text-sm font-medium text-fg" : "text-sm text-fg-muted"}>{t.chef?.full_name ?? "Aucun chef"}</p>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
