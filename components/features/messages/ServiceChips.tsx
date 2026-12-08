"use client";

import { useMemo } from "react";
import { useServices } from "@/components/app/HotelLists";
import { servicePicked, servicesOf, toggleService, type ChatPerson } from "@/lib/messages";
import { ToggleChip } from "@/components/ui/toggle-chip";
import { cn } from "@/lib/utils";

/**
 * One chip per service among the people a group may take, as in an event's « Services
 * concernés »: a tap picks all of that service's people, a second tap takes them back
 * out. The people stay ticked one by one in the list below, so one can still be left out.
 */
export function ServiceChips({ people, chosen, onChange, className }: { people: readonly ChatPerson[]; chosen: number[]; onChange: (next: number[]) => void; className?: string }) {
  const services = useServices();
  const groups = useMemo(() => servicesOf(people, services.name), [people, services]);
  if (groups.length === 0) return null;
  return (
    <fieldset className={cn("flex min-w-0 flex-col gap-2", className)}>
      <legend className="mb-1.5 text-sm font-medium text-fg-secondary">Ajouter un service entier</legend>
      <div className="flex flex-wrap gap-2">
        {groups.map((g) => {
          const state = servicePicked(chosen, g.ids);
          const picked = g.ids.filter((id) => chosen.includes(id)).length;
          const label = services.name(g.department);
          return (
            <ToggleChip
              key={g.department}
              pressed={state === "all" ? true : state === "some" ? "mixed" : false}
              onClick={() => onChange(toggleService(chosen, g.ids))}
              label={label}
              trailing={state === "some" ? `${picked}/${g.ids.length}` : g.ids.length}
              ariaLabel={`${label}, ${g.ids.length} ${g.ids.length > 1 ? "personnes" : "personne"}`}
            />
          );
        })}
      </div>
    </fieldset>
  );
}
