"use client";

import { useId, useMemo, useState, type ReactNode } from "react";
import { ArrowLeft, Check, LoaderCircle, Search, UsersRound } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Field, Select, TextInput } from "@/components/features/Forms";
import { useJobs, useServices } from "@/components/app/HotelLists";
import { useActions } from "@/hooks/useActions";
import { avatarSrc } from "@/lib/avatar";
import { canCreateGroups, canPickForGroup, type ChatPerson, type GroupRights } from "@/lib/messages";
import { cn } from "@/lib/utils";
import { createGroup, openDirectConversation } from "@/app/message-actions";
import { ServiceChips } from "./ServiceChips";

export type NewChatStep = "start" | "group";
type Outcome = { success: boolean; error?: string; data?: { id: number } };

/** The value of « Service du groupe » for a group of several services. */
const SEVERAL = "";

/** First letter for the A–Z headings, accents removed ("Émna" under E). */
const letterOf = (name: string) => name.normalize("NFD").replace(/\p{Diacritic}/gu, "").charAt(0).toLocaleUpperCase("fr") || "#";

/** Runs a create/open action and opens the conversation it returns. */
function useOpener(onOpened: (conversationId: number) => void, reset: () => void) {
  const { run, flash, isPending } = useActions();
  // which row or button started it, to spin there
  const [busy, setBusy] = useState<string | null>(null);
  const go = (action: () => Promise<Outcome>, fallback: string, key = "form") => {
    setBusy(key);
    run(async () => {
      const res = await action();
      if (res.success && res.data) {
        reset();
        onOpened(res.data.id);
      } else flash("danger", res.error || fallback);
    });
  };
  return { go, isPending, busy: isPending ? busy : null };
}

/**
 * Starting a conversation, in the list's place like a messenger: everyone A–Z (a tap
 * opens the direct conversation), or a new group for whoever manages groups: direction,
 * HR and the admin, for any service or several; a chef de service, for their own
 * service with its people (lib/messages.ts GroupRights).
 */
export function NewChatPanel({
  step,
  onStep,
  onClose,
  meId,
  people,
  groupRights,
  departments,
  onOpened,
}: {
  step: NewChatStep;
  onStep: (step: NewChatStep) => void;
  onClose: () => void;
  meId: number;
  people: ChatPerson[];
  groupRights: GroupRights;
  /** The services a group may belong to (direction, HR, the admin choose). */
  departments: { value: string; label: string }[];
  onOpened: (conversationId: number) => void;
}) {
  const id = useId();
  const jobs = useJobs();
  const services = useServices();
  const [search, setSearch] = useState("");
  const [name, setName] = useState("");
  const [chosen, setChosen] = useState<number[]>([]);
  // a chef's group is of their service; direction, HR and the admin pick one, or several
  const firstDepartment = groupRights.all ? SEVERAL : (groupRights.department ?? SEVERAL);
  const [department, setDepartment] = useState<string>(firstDepartment);
  const groupDepartment = department || null;
  const { go, isPending, busy } = useOpener(onOpened, () => {
    setName("");
    setChosen([]);
    setSearch("");
    setDepartment(firstDepartment);
  });

  const everyoneElse = useMemo(() => people.filter((p) => p.id !== meId), [people, meId]);
  const others = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("fr");
    return everyoneElse
      .filter((p) => !q || p.full_name.toLocaleLowerCase("fr").includes(q) || services.name(p.department).toLocaleLowerCase("fr").includes(q) || jobs.label(p.role).toLocaleLowerCase("fr").includes(q))
      .sort((a, b) => a.full_name.localeCompare(b.full_name, "fr"));
  }, [everyoneElse, search, jobs, services]);
  // who may be in the group being made: anyone, or the chef's own service (the chips ignore the search)
  const mayPick = (p: ChatPerson) => canPickForGroup(groupRights, groupDepartment, p);
  const pickable = others.filter(mayPick);
  const pickableAll = everyoneElse.filter(mayPick);

  const back = () => {
    setSearch("");
    if (step === "start") onClose();
    else onStep("start");
  };
  const toggle = (personId: number) => setChosen((prev) => (prev.includes(personId) ? prev.filter((x) => x !== personId) : [...prev, personId]));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-16 shrink-0 items-center gap-2 pl-2 pr-3">
        <button type="button" onClick={back} aria-label="Retour" className="focus-ring grid size-10 shrink-0 place-items-center rounded-full text-fg-secondary transition-colors hover:bg-surface-hover hover:text-fg [&>svg]:size-5">
          <ArrowLeft aria-hidden />
        </button>
        <h1 className="min-w-0 flex-1 truncate text-base font-medium text-fg">{step === "group" ? "Nouveau groupe" : "Nouvelle discussion"}</h1>
      </div>

      <div className="px-3 pb-2">
        <label className="relative block">
          <span className="sr-only">Rechercher une personne</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-muted" aria-hidden />
          <TextInput type="search" autoFocus value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher un nom, une fonction ou un service" className="h-10 pl-9" />
        </label>
      </div>

      <div className="chat-scroll min-h-0 flex-1 overflow-y-auto pb-3">
        {step === "start" && (
          <>
            {!search && canCreateGroups(groupRights) && (
              <div className="px-2">
                <ActionRow icon={<UsersRound />} label="Nouveau groupe" onClick={() => onStep("group")} />
              </div>
            )}
            <PeopleAZ people={others} empty={search ? "Personne ne correspond à cette recherche." : "Personne d’autre pour l’instant."}>
              {(p) => (
                <button
                  type="button"
                  disabled={isPending}
                  aria-busy={busy === `p${p.id}` || undefined}
                  onClick={() => go(() => openDirectConversation(p.id), "Impossible d’ouvrir la discussion.", `p${p.id}`)}
                  className={cn("focus-ring flex h-[4.5rem] w-full items-center gap-3 rounded-xl px-3 text-left transition-colors hover:bg-surface-hover disabled:opacity-60", busy === `p${p.id}` && "bg-surface-hover disabled:opacity-100")}
                >
                  <PersonLine person={p} />
                  {busy === `p${p.id}` && <LoaderCircle className="size-5 shrink-0 animate-spin text-fg-muted" aria-label="Ouverture…" />}
                </button>
              )}
            </PeopleAZ>
          </>
        )}

        {step === "group" && (
          <>
            <div className="flex flex-col gap-3 px-4 pb-2 pt-1">
              <Field label="Nom du groupe" htmlFor={`${id}-group`}>
                <TextInput id={`${id}-group`} autoComplete="off" maxLength={80} placeholder="ex. Séminaire du 12 décembre" value={name} onChange={(e) => setName(e.target.value)} />
              </Field>
              {groupRights.all ? (
                <Field label="Service du groupe" htmlFor={`${id}-service`} hint={department ? "Le chef de ce service pourra aussi le gérer." : "La direction, les RH et l’administrateur le gèrent."}>
                  <Select
                    id={`${id}-service`}
                    value={department}
                    options={[{ value: SEVERAL, label: "Plusieurs services" }, ...departments]}
                    onChange={(value) => {
                      setDepartment(value);
                      // nobody chosen stays out of sight: the list shows only who may be in it
                      setChosen((prev) => prev.filter((pid) => canPickForGroup(groupRights, value || null, others.find((p) => p.id === pid) ?? { department: "" })));
                    }}
                  />
                </Field>
              ) : (
                <p className="text-sm text-fg-muted">Un groupe du service {services.name(groupRights.department ?? "")}, avec ses membres.</p>
              )}
              <ServiceChips people={pickableAll} chosen={chosen} onChange={setChosen} />
            </div>
            <PeopleAZ people={pickable} empty="Personne ne correspond à cette recherche.">
              {(p) => {
                const on = chosen.includes(p.id);
                return (
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={on}
                    onClick={() => toggle(p.id)}
                    className="focus-ring flex h-[4.5rem] w-full items-center gap-3 rounded-xl px-3 text-left transition-colors hover:bg-surface-hover"
                  >
                    <PersonLine person={p} />
                    <span className={cn("grid size-5 shrink-0 place-items-center rounded-full border-2", on ? "border-brand bg-brand text-brand-foreground" : "border-border-strong")} aria-hidden>
                      {on && <Check className="size-3" strokeWidth={3} />}
                    </span>
                  </button>
                );
              }}
            </PeopleAZ>
          </>
        )}
      </div>

      {step === "group" && (
        <div className="shrink-0 border-t border-border px-4 py-3">
          <GreenButton loading={busy === "form"} disabled={isPending || !name.trim() || chosen.length === 0} onClick={() => go(() => createGroup(name, chosen, groupDepartment), "Impossible de créer le groupe.")}>
            {chosen.length ? `Créer le groupe (${chosen.length + 1} personnes)` : "Choisissez au moins une personne"}
          </GreenButton>
        </div>
      )}
    </div>
  );
}

function ActionRow({ icon, label, onClick }: { icon: ReactNode; label: string; onClick: () => void }) {
  return (
    <button type="button" onClick={onClick} className="focus-ring flex h-[4.5rem] w-full items-center gap-3 rounded-xl px-3 text-left transition-colors hover:bg-surface-hover">
      <span className="grid size-12 shrink-0 place-items-center rounded-full bg-brand text-brand-foreground [&>svg]:size-5" aria-hidden>
        {icon}
      </span>
      <span className="text-[15px] text-fg">{label}</span>
    </button>
  );
}

/** Everyone, under a letter heading per initial. */
function PeopleAZ({ people, empty, children }: { people: ChatPerson[]; empty: string; children: (p: ChatPerson) => ReactNode }) {
  if (people.length === 0) return <p className="px-6 py-8 text-center text-sm text-fg-muted">{empty}</p>;
  let previous = "";
  return (
    <ul className="px-2">
      {people.map((p) => {
        const letter = letterOf(p.full_name);
        const heading = letter !== previous;
        previous = letter;
        return (
          <li key={p.id}>
            {heading && <p className="px-4 pb-1 pt-5 text-xs font-medium text-fg-muted">{letter}</p>}
            {children(p)}
          </li>
        );
      })}
    </ul>
  );
}

/** A person: face, name, then job and service. `compact`: in a sheet; `suffix`: e.g. « Vous ». */
export function PersonLine({ person, compact = false, suffix }: { person: ChatPerson; compact?: boolean; suffix?: string }) {
  const jobs = useJobs();
  const services = useServices();
  return (
    <>
      <Avatar src={avatarSrc({ username: person.username })} name={person.full_name} size="md" className={compact ? "size-10" : "size-12"} />
      <span className="min-w-0 flex-1">
        <span className={cn("block truncate text-fg", compact ? "text-sm font-medium" : "text-[15px]")}>
          {person.full_name}
          {suffix && <span className="ml-1.5 font-normal text-fg-muted">· {suffix}</span>}
        </span>
        <span className="block truncate text-sm text-fg-muted">
          {jobs.label(person.role)} · {services.name(person.department)}
        </span>
      </span>
    </>
  );
}

function GreenButton({ disabled, loading = false, onClick, children }: { disabled: boolean; loading?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <Button type="button" variant="primary" fullWidth disabled={disabled} isLoading={loading} loadingText="Création…" onClick={onClick}>
      {children}
    </Button>
  );
}
