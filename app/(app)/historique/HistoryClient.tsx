"use client";

import { useEffect, useMemo, useState } from "react";
import { ResponsiveSheet } from "@/components/app/ResponsiveSheet";
import { useProblems } from "@/components/app/HotelLists";
import { TicketTrail } from "@/components/features/detail/TicketTrail";
import { FilterBar, SearchAndFilters, SearchInput, SelectField } from "@/components/features/Filters";
import { Line, Lines, Section, ShowMore } from "@/components/features/PageParts";
import { EmptyState, PageStack } from "@/components/features/Panel";
import { RequestPhotos } from "@/components/features/RequestPhotos";
import { Button } from "@/components/ui/button";
import { TabBar } from "@/components/ui/tab-bar";
import { useActions } from "@/hooks/useActions";
import { formatDayTitle } from "@/lib/calendar";
import { formatTime, toHotelDateTimeValue } from "@/lib/datetime";
import { formatIncidentDate } from "@/lib/format";
import { kindWords } from "@/lib/request-kinds";
import { HISTORY_PAGE, doneBy, reopenable, roomNameOf, roomNumberOf } from "@/lib/tickets";
import type { Reclamation } from "@/utils/roomsData";
import { reopenRequest } from "@/app/actions";
import { workHistory } from "@/app/work-actions";

/** « Aujourd’hui », « Hier », then « Lundi 21 décembre », with the year when it is another one. */
function dayTitle(resolvedAt: string): string {
  const { relative } = formatIncidentDate(resolvedAt);
  if (relative === "Aujourd’hui" || relative === "Hier") return relative;
  const day = toHotelDateTimeValue(resolvedAt).slice(0, 10);
  const year = day.slice(0, 4);
  return `${formatDayTitle(day)}${year === toHotelDateTimeValue(Date.now()).slice(0, 4) ? "" : ` ${year}`}`;
}

/** Requests resolved the same day, under its name; the list is already newest first. */
function byDay(tickets: readonly Reclamation[]): { title: string; tickets: Reclamation[] }[] {
  const days: { title: string; tickets: Reclamation[] }[] = [];
  for (const ticket of tickets) {
    const title = dayTitle(ticket.resolved_at!);
    if (days.at(-1)?.title === title) days.at(-1)!.tickets.push(ticket);
    else days.push({ title, tickets: [ticket] });
  }
  return days;
}

export type HistoryPerson = { id: number; full_name: string; department: string };

/** The tab with every service. */
const ALL = "";

/**
 * What was resolved, newest first, with the note left each time (app/work-actions.ts
 * workHistory decides whose). `services`: a tab for each listed one, given to whoever sees
 * them all; `people`: the filter by person, empty for someone who sees their own work.
 */
export function HistoryClient({ services, people, mayReopen }: { services: readonly { code: string; name: string; listed: boolean }[]; people: readonly HistoryPerson[]; mayReopen: boolean }) {
  const { run, refused, flash, isPending } = useActions();
  const catalog = useProblems();
  const [service, setService] = useState(ALL);
  const [room, setRoom] = useState("");
  /** 0: everyone. */
  const [person, setPerson] = useState(0);
  const [limit, setLimit] = useState(HISTORY_PAGE);
  const [loaded, setLoaded] = useState<{ tickets: Reclamation[]; more: boolean } | "failed" | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [opened, setOpened] = useState<Reclamation | null>(null);
  const [confirming, setConfirming] = useState(false);
  const names = useMemo(() => new Map(services.map((s) => [s.code, s.name])), [services]);
  const listed = services.filter((s) => s.listed);
  const choices = service === ALL ? people : people.filter((p) => p.department === service);

  useEffect(() => {
    let current = true;
    // a room number being typed: one read once it is there
    const timer = setTimeout(
      () =>
        workHistory({ department: service || undefined, room: room.trim(), staffId: person || undefined, limit })
          .then((res) => current && setLoaded(res.success ? res.data : "failed"))
          .catch(() => current && setLoaded("failed")),
      room ? 300 : 0
    );
    return () => {
      current = false;
      clearTimeout(timer);
    };
    // `people` is new each time the page's data is: the list is then read again
  }, [service, room, person, limit, people, attempt]);

  const search = (
    <SearchInput
      label="Chercher une chambre"
      placeholder="Chambre"
      value={room}
      onChange={(value) => {
        setRoom(value);
        setLimit(HISTORY_PAGE);
      }}
    />
  );
  const open = (ticket: Reclamation) => {
    setConfirming(false);
    setOpened(ticket);
  };

  const reopen = (ticket: Reclamation) =>
    run(async () => {
      const words = kindWords(ticket.department);
      const res = await reopenRequest(ticket.id);
      if (!res.success) return refused(res, res.error || `Impossible de rouvrir ${words.the}.`);
      setLoaded((now) => (now && now !== "failed" ? { ...now, tickets: now.tickets.filter((t) => t.id !== ticket.id) } : now));
      flash("success", `${roomNameOf(ticket)} : ${words.one} rouverte, elle revient « À prendre ».`);
    });

  return (
    <PageStack>
      {listed.length > 0 && (
        <TabBar
          label="Services"
          tabs={[{ id: ALL, label: "Tous" }, ...listed.map((s) => ({ id: s.code, label: s.name }))]}
          value={service}
          onChange={(code) => {
            if (code === service) return;
            setService(code);
            setPerson(0);
            setLimit(HISTORY_PAGE);
            setLoaded(null);
          }}
        />
      )}
      {people.length > 0 ? (
        <SearchAndFilters key={service} search={search} active={person ? 1 : 0}>
          <SelectField
            label="Personne"
            value={person}
            onChange={(value) => {
              setPerson(value);
              setLimit(HISTORY_PAGE);
            }}
            options={[{ value: 0, label: service === ALL && listed.length ? "Tout le personnel" : "Toute l’équipe" }, ...choices.map((m) => ({ value: m.id, label: m.full_name }))]}
          />
        </SearchAndFilters>
      ) : (
        <FilterBar>{search}</FilterBar>
      )}

      {loaded === null ? (
        <div role="status" aria-busy="true" className="flex flex-col gap-3">
          <span className="sr-only">Chargement</span>
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="h-14 animate-pulse rounded-lg bg-surface-hover" />
          ))}
        </div>
      ) : loaded === "failed" ? (
        <div className="flex flex-col items-center">
          <EmptyState title="Impossible d’afficher l’historique" />
          <Button variant="outline" size="touch" onClick={() => setAttempt((n) => n + 1)}>
            Réessayer
          </Button>
        </div>
      ) : loaded.tickets.length === 0 ? (
        <EmptyState title={room.trim() ? `Rien pour la chambre ${room.trim()}` : "Rien de résolu pour l’instant"} />
      ) : (
        <>
          {byDay(loaded.tickets).map((day) => (
            <Section key={day.title} title={day.title}>
              <Lines>
                {day.tickets.map((ticket) => (
                  <Line
                    key={ticket.id}
                    onClick={() => open(ticket)}
                    chevron
                    title={`${roomNumberOf(ticket)} · ${catalog.label(ticket)}`}
                    detail={
                      <>
                        {ticket.resolution_note && <span className="line-clamp-2 text-fg-secondary">{ticket.resolution_note}</span>}
                        <span className="block">{[formatTime(ticket.resolved_at!), service === ALL && names.get(ticket.department), people.length > 0 && doneBy(ticket)].filter(Boolean).join(" · ")}</span>
                      </>
                    }
                  />
                ))}
              </Lines>
            </Section>
          ))}
          {loaded.more && <ShowMore left={1} onClick={() => setLimit((n) => n + HISTORY_PAGE)} />}
        </>
      )}

      <ResponsiveSheet open={opened !== null} onOpenChange={(isOpen) => !isOpen && setOpened(null)} title={opened ? roomNameOf(opened) : ""} description={opened ? catalog.label(opened) : undefined}>
        {opened && (
          <div className="flex flex-col gap-5">
            {opened.description && <p className="whitespace-pre-line text-sm">{opened.description}</p>}
            <TicketTrail ticket={opened} />
            <RequestPhotos requestId={opened.id} />
            {mayReopen && reopenable(opened) && (
              <Button
                variant={confirming ? "primary" : "outline"}
                size="lg"
                className="w-full justify-center"
                disabled={isPending}
                onClick={() => {
                  if (!confirming) return setConfirming(true);
                  setOpened(null);
                  reopen(opened);
                }}
              >
                {confirming ? "Confirmer : rouvrir" : "Rouvrir"}
              </Button>
            )}
          </div>
        )}
      </ResponsiveSheet>
    </PageStack>
  );
}
