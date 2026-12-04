"use client";

import { useId, useMemo, useState, type ReactNode } from "react";
import { ArrowLeft, Check, LoaderCircle, Search, UsersRound } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { Button, buttonClasses } from "@/components/ui/button";
import { Field, Segmented, Select, TextInput } from "@/components/features/Forms";
import { useJobs, useServices } from "@/components/app/HotelLists";
import { useActions } from "@/hooks/useActions";
import { avatarSrc } from "@/lib/avatar";
import type { ChatPerson } from "@/lib/messages";
import { ROLES, ROLE_LABEL } from "@/lib/roles";
import { cn } from "@/lib/utils";
import { createChannel, createGroup, joinChannel, openDirectConversation } from "@/app/message-actions";
import { ChannelIcon } from "./icons";

export type NewChatStep = "start" | "group";
type ChannelFor = "everyone" | "role" | "department";
type Outcome = { success: boolean; error?: string; data?: { id: number } };

const CHANNEL_FOR: { value: ChannelFor; label: string }[] = [
  { value: "everyone", label: "Public" },
  { value: "role", label: "Un accès" },
  { value: "department", label: "Un service" },
];
const ROLE_OPTIONS = ROLES.map((r) => ({ value: r as string, label: ROLE_LABEL[r] }));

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
 * opens the direct conversation), or a new private group.
 */
export function NewChatPanel({
  step,
  onStep,
  onClose,
  meId,
  people,
  onOpened,
}: {
  step: NewChatStep;
  onStep: (step: NewChatStep) => void;
  onClose: () => void;
  meId: number;
  people: ChatPerson[];
  onOpened: (conversationId: number) => void;
}) {
  const id = useId();
  const jobs = useJobs();
  const services = useServices();
  const [search, setSearch] = useState("");
  const [name, setName] = useState("");
  const [chosen, setChosen] = useState<number[]>([]);
  const { go, isPending, busy } = useOpener(onOpened, () => {
    setName("");
    setChosen([]);
    setSearch("");
  });

  const others = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("fr");
    return people
      .filter((p) => p.id !== meId)
      .filter((p) => !q || p.full_name.toLocaleLowerCase("fr").includes(q) || services.name(p.department).toLocaleLowerCase("fr").includes(q) || jobs.label(p.role).toLocaleLowerCase("fr").includes(q))
      .sort((a, b) => a.full_name.localeCompare(b.full_name, "fr"));
  }, [people, meId, search, jobs, services]);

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
            {!search && (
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
            <div className="px-4 pb-2 pt-1">
              <Field label="Nom du groupe" htmlFor={`${id}-group`}>
                <TextInput id={`${id}-group`} autoComplete="off" maxLength={80} placeholder="ex. Séminaire du 12 décembre" value={name} onChange={(e) => setName(e.target.value)} />
              </Field>
            </div>
            <PeopleAZ people={others} empty="Personne ne correspond à cette recherche.">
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
          <GreenButton loading={busy === "form"} disabled={isPending || !name.trim() || chosen.length === 0} onClick={() => go(() => createGroup(name, chosen), "Impossible de créer le groupe.")}>
            {chosen.length ? `Créer le groupe (${chosen.length + 1} personnes)` : "Choisissez au moins une personne"}
          </GreenButton>
        </div>
      )}
    </div>
  );
}

/** The public channels I can still join. */
export function ChannelsDirectory({ openChannels, onOpened }: { openChannels: { id: number; name: string }[]; onOpened: (conversationId: number) => void }) {
  const { go, isPending, busy } = useOpener(onOpened, () => {});

  return (
    <div className="flex flex-col gap-5 px-4 pt-2">
      <section>
        <h2 className="mb-1 text-sm font-medium text-fg-secondary">Canaux publics à rejoindre</h2>
        {openChannels.length === 0 ? (
          <p className="py-2 text-sm text-fg-muted">Vous êtes déjà dans tous les canaux publics.</p>
        ) : (
          <ul className="-mx-2">
            {openChannels.map((c) => (
              <li key={c.id}>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => go(() => joinChannel(c.id), "Impossible de rejoindre le canal.", `c${c.id}`)}
                  className="focus-ring flex h-16 w-full items-center gap-3 rounded-xl px-2 text-left transition-colors hover:bg-surface-hover disabled:opacity-60"
                >
                  <span className="grid size-12 shrink-0 place-items-center rounded-full bg-surface-hover text-fg-muted [&>svg]:size-5">
                    <ChannelIcon aria-hidden />
                  </span>
                  <span className="min-w-0 flex-1 truncate text-[15px] text-fg">{c.name}</span>
                  <span className={buttonClasses({ variant: "outline", size: "sm", className: "shrink-0" })}>
                    {busy === `c${c.id}` ? <LoaderCircle className="size-3.5 animate-spin" aria-hidden /> : null}
                    {busy === `c${c.id}` ? "Ouverture…" : "Rejoindre"}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

/**
 * Creating a channel (management, the IT manager and the admin), in the list's place:
 * public, or kept for a role or a service, whose members are then added by themselves.
 */
export function NewChannelPanel({
  departments,
  onClose,
  onOpened,
}: {
  departments: { value: string; label: string }[];
  onClose: () => void;
  onOpened: (conversationId: number) => void;
}) {
  const id = useId();
  const [name, setName] = useState("");
  const [channelFor, setChannelFor] = useState<ChannelFor>("everyone");
  const [role, setRole] = useState<string>(ROLE_OPTIONS[0].value);
  const [department, setDepartment] = useState(departments[0]?.value ?? "");
  const { go, isPending, busy } = useOpener(onOpened, () => setName(""));

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <div className="flex h-16 shrink-0 items-center gap-2 pl-2 pr-3">
        <button type="button" onClick={onClose} aria-label="Retour" className="focus-ring grid size-10 shrink-0 place-items-center rounded-full text-fg-secondary transition-colors hover:bg-surface-hover hover:text-fg [&>svg]:size-5">
          <ArrowLeft aria-hidden />
        </button>
        <h1 className="min-w-0 flex-1 truncate text-base font-medium text-fg">Nouveau canal</h1>
      </div>
      <div className="chat-scroll min-h-0 flex-1 overflow-y-auto px-4 pb-4">
        <section className="flex flex-col gap-4 pt-1">
          <Field label="Nom du canal" htmlFor={`${id}-channel`}>
            <TextInput id={`${id}-channel`} autoFocus autoComplete="off" maxLength={80} placeholder="ex. Équipe de nuit" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Segmented label="Pour qui" value={channelFor} onChange={setChannelFor} options={CHANNEL_FOR} />
          {channelFor === "role" && (
            <Field label="Accès" htmlFor={`${id}-role`} hint="Toutes les personnes ayant cet accès en font partie, automatiquement.">
              <Select id={`${id}-role`} value={role} options={ROLE_OPTIONS} onChange={setRole} />
            </Field>
          )}
          {channelFor === "department" && (
            <Field label="Service" htmlFor={`${id}-dept`} hint="Toutes les personnes de ce service en font partie, automatiquement.">
              <Select id={`${id}-dept`} value={department} options={departments} onChange={setDepartment} />
            </Field>
          )}
          {channelFor === "everyone" && <p className="text-sm text-fg-muted">Tout le personnel peut le voir et le rejoindre.</p>}
          <GreenButton
            loading={busy === "form"}
            disabled={isPending || !name.trim()}
            onClick={() => go(() => createChannel(name, channelFor === "role" ? { role } : channelFor === "department" ? { department } : {}), "Impossible de créer le canal.")}
          >
            Créer le canal
          </GreenButton>
        </section>
      </div>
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

function PersonLine({ person }: { person: ChatPerson }) {
  const jobs = useJobs();
  const services = useServices();
  return (
    <>
      <Avatar src={avatarSrc({ username: person.username })} name={person.full_name} size="md" className="size-12" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[15px] text-fg">{person.full_name}</span>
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
