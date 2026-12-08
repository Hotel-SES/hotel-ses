"use client";

import { useMemo } from "react";
import { Check } from "lucide-react";
import { useServices } from "@/components/app/HotelLists";
import { servicePicked, servicesOf, toggleService, type ChatPerson } from "@/lib/messages";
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
            <button
              key={g.department}
              type="button"
              aria-pressed={state === "all" ? true : state === "some" ? "mixed" : false}
              aria-label={`${label}, ${g.ids.length} ${g.ids.length > 1 ? "personnes" : "personne"}`}
              onClick={() => onChange(toggleService(chosen, g.ids))}
              className={cn(
                "focus-ring inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3 text-sm transition-colors",
                state === "all" ? "border-brand bg-brand text-brand-foreground" : state === "some" ? "border-brand text-fg hover:bg-surface-hover" : "border-border text-fg-secondary hover:bg-surface-hover"
              )}
            >
              {state === "all" && <Check className="size-3.5" strokeWidth={3} aria-hidden />}
              {label}
              <span className={cn("tabular-nums", state === "all" ? "opacity-80" : "text-fg-muted")} aria-hidden>
                {state === "some" ? `${picked}/${g.ids.length}` : g.ids.length}
              </span>
            </button>
          );
        })}
      </div>
    </fieldset>
  );
}
