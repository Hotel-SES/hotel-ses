"use client";

import { useMemo } from "react";
import type { Staff } from "@/utils/roomsData";
import { Line, Lines, Section } from "@/components/features/PageParts";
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
    <Section title="Chefs de service">
      <Lines className="md:grid md:grid-cols-2 md:gap-x-8">
        {teams.map((t) => (
          <Line
            key={t.code}
            title={t.label}
            detail={plural(t.others + (t.chef ? 1 : 0), "employé")}
            trailing={<span className={t.chef ? "text-sm text-fg" : "text-sm text-fg-muted"}>{t.chef?.full_name ?? "Aucun chef"}</span>}
          />
        ))}
      </Lines>
    </Section>
  );
}
