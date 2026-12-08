"use client";

import { useId, useState, type ReactNode } from "react";
import { Archive, ArchiveRestore, ArrowDown, ArrowUp, BriefcaseBusiness, Building2, Check, CircleHelp, DoorOpen, ListChecks, Lock, Megaphone, Pencil, Plus, Sparkles, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AnimatedTabs } from "@/components/ui/animated-tabs";
import { Switch } from "@/components/ui/switch";
import { PageStack, Panel } from "@/components/features/Panel";
import { Field, Select, TextInput } from "@/components/features/Forms";
import { cn } from "@/lib/utils";
import {
  addBlock,
  addChannel,
  addJob,
  addProblem,
  addService,
  adoptOtherProblem,
  moveJobToService,
  moveListItem,
  renameListItem,
  renameService,
  setJobAccess,
  setListItemArchived,
  setServiceArchived,
  setServiceReceivesRequests,
} from "@/app/list-actions";
import { useActions } from "@/hooks/useActions";
import { useUrlFilters } from "@/hooks/useUrlFilters";
import { departmentIcon } from "@/lib/icons";
import { plural } from "@/lib/format";
import type { BlockItem, ChannelItem, JobItem, Service } from "@/lib/lists";
import { ROLES, ROLE_LABEL, type Role } from "@/lib/roles";
import type { HotelRoom } from "@/utils/roomsData";
import { OTHER_PROBLEM_LABEL, PROBLEM_LABEL_MAX, PROBLEM_LABEL_MIN, byPosition, type OtherSuggestion, type ProblemItem } from "@/lib/problems";
import { InventoryClient } from "./InventoryClient";

type Result = { success: boolean; error?: string; stale?: true; data?: unknown };
/**
 * Runs one change and says how it went (`done`: the words, or built from the result).
 * `after` (closing a form) runs once it saved, and also when it was refused because the
 * screen was out of date: the latest data is then loaded, and an open form would hide it.
 */
type Change = (send: () => Promise<Result>, done: string | ((res: Result) => string), after?: () => void) => void;

type TabId = "rooms" | "blocks" | "services" | "jobs" | "problems" | "channels";

/** The accesses a fonction may give: every one but the administrator's (« Administrateur » only). */
const ACCESS_OPTIONS = ROLES.filter((r) => r !== "admin").map((r) => ({ value: r, label: ROLE_LABEL[r] }));

/**
 * « Configuration »: how the hotel is set up, one tab each.
 * - Chambres, Blocs (the admin): the rooms, and the blocks (wings, buildings) they are in.
 * - Services: their names, which receive requests; archived, never deleted.
 * - Fonctions: per service, each with the access its holders get. « Administrateur »
 *   is locked: the only one with the administrator's access.
 * - Problèmes: the problems reception picks from, per service receiving requests, and
 *   the « Autre » that keep coming back, to add to the list.
 * - Canaux: where marketing events are published (Instagram, Presse…).
 * Items are added, renamed, reordered, archived (no longer offered; what already names
 * them keeps them) and restored. Each change is a server action; the page then shows
 * the saved lists.
 */
export function ConfigClient({
  rooms,
  problems,
  jobs,
  blocks,
  channels,
  services,
  suggestions,
  suggestDays,
  suggestMin,
}: {
  /** null: this role does not manage the rooms (no Chambres or Blocs tab). */
  rooms: HotelRoom[] | null;
  problems: ProblemItem[];
  jobs: JobItem[];
  blocks: BlockItem[];
  channels: ChannelItem[];
  services: Service[];
  suggestions: OtherSuggestion[];
  suggestDays: number;
  suggestMin: number;
}) {
  const actions = useActions();
  const tabs = [
    ...(rooms ? [{ id: "rooms", label: "Chambres", icon: <DoorOpen className="size-4" aria-hidden /> }] : []),
    ...(rooms ? [{ id: "blocks", label: "Blocs", icon: <Building2 className="size-4" aria-hidden /> }] : []),
    { id: "services", label: "Services", icon: <Users className="size-4" aria-hidden /> },
    { id: "jobs", label: "Fonctions", icon: <BriefcaseBusiness className="size-4" aria-hidden /> },
    { id: "problems", label: "Problèmes", icon: <ListChecks className="size-4" aria-hidden />, badge: suggestions.length || undefined },
    { id: "channels", label: "Canaux", icon: <Megaphone className="size-4" aria-hidden /> },
  ];
  const [filters, setFilters] = useUrlFilters(rooms ? ROOMS_FIRST : SERVICES_FIRST);
  const tab = (tabs.some((t) => t.id === filters.tab) ? filters.tab : tabs[0].id) as TabId;
  const change: Change = (send, done, after) =>
    actions.run(async () => {
      const res = await send();
      if (!res.success) {
        actions.refused(res, res.error || "La modification n’a pas été enregistrée.");
        if (res.stale) after?.();
        return;
      }
      actions.flash("success", typeof done === "function" ? done(res) : done);
      after?.();
    });
  const open = services.filter((s) => !s.archived_at);
  const receiving = open.filter((s) => s.receives_requests);
  const pending = actions.isPending;

  return (
    <PageStack>
      <AnimatedTabs tabs={tabs} activeTab={tab} onChange={(id) => setFilters({ tab: id })} renderContent={false} tabsContainerClassName="no-scrollbar max-w-full self-start overflow-x-auto" />

      {tab === "rooms" && rooms ? (
        <InventoryClient rooms={rooms} />
      ) : tab === "blocks" ? (
        <Panel
          title="Blocs"
          description="Les ailes et bâtiments de l’hôtel, dans l’ordre du plan. Un bloc archivé n’est plus proposé ; ses chambres le gardent."
          icon={<Building2 />}
        >
          <div className="max-w-2xl">
            <ItemList title="Blocs de l’hôtel" icon={<Building2 className="size-4" aria-hidden />} items={blocks} noun={["bloc", "Nouveau bloc"]} add={addBlock} pending={pending} change={change} />
          </div>
        </Panel>
      ) : tab === "channels" ? (
        <Panel title="Canaux" description="Où paraissent les événements marketing du calendrier. Un canal archivé n’est plus proposé ; les événements qui le nomment le gardent." icon={<Megaphone />}>
          <div className="max-w-2xl">
            <ItemList title="Canaux marketing" icon={<Megaphone className="size-4" aria-hidden />} items={channels} noun={["canal", "Nouveau canal", "canaux"]} add={addChannel} pending={pending} change={change} />
          </div>
        </Panel>
      ) : tab === "services" ? (
        <ServicesPanel services={services} jobs={jobs} pending={pending} change={change} />
      ) : tab === "jobs" ? (
        <Panel
          title="Fonctions"
          description="Chaque fonction appartient à un service et donne un accès à l’application. Un nouvel accès vaut pour les prochaines personnes ; Comptes le change pour une personne. Une fonction archivée reste à ceux qui l’ont."
          icon={<BriefcaseBusiness />}
        >
          {/* one card per line, at a width where name, access and actions fit on one line; two side by side only on a very wide screen */}
          <div className="grid max-w-3xl grid-cols-1 items-start gap-4 2xl:max-w-none 2xl:grid-cols-2">
            {open.map((service) => {
              const Icon = departmentIcon(service.code);
              return (
                <ItemList
                  key={service.code}
                  title={service.name}
                  icon={<Icon className="size-4" aria-hidden />}
                  items={jobs.filter((j) => j.department === service.code)}
                  noun={["fonction", "Nouvelle fonction"]}
                  add={(label, access) => addJob(label, service.code, access ?? "staff")}
                  withAccess
                  aside={(item) => <JobAccess job={item as JobItem} pending={pending} change={change} />}
                  moveTo={{ label: "Service", options: open.map((s) => ({ value: s.code, label: s.name })), send: moveJobToService }}
                  pending={pending}
                  change={change}
                />
              );
            })}
          </div>
        </Panel>
      ) : (
        <>
          {suggestions.length > 0 && (
            <Panel
              title="À ajouter à la liste ?"
              description={`Des problèmes écrits en « ${OTHER_PROBLEM_LABEL} » ${suggestMin} fois ou plus en ${suggestDays} jours. Les noms presque identiques sont réunis : cochez ceux qui parlent du même problème.`}
              icon={<Sparkles />}
            >
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
                {suggestions.map((s) => (
                  <SuggestionCard key={s.key} suggestion={s} services={receiving} days={suggestDays} pending={pending} change={change} />
                ))}
              </div>
            </Panel>
          )}

          <Panel
            title="Problèmes des demandes"
            description={`Ce que la réception choisit en signalant un problème, dans cet ordre ; « ${OTHER_PROBLEM_LABEL} » vient toujours en dernier. Un problème archivé reste sur les anciennes demandes.`}
            icon={<ListChecks />}
          >
            {receiving.length ? (
              <div className="grid grid-cols-1 items-start gap-4 xl:grid-cols-2">
                {receiving.map((service) => {
                  const Icon = departmentIcon(service.code);
                  return (
                    <ItemList
                      key={service.code}
                      title={service.name}
                      icon={<Icon className="size-4" aria-hidden />}
                      items={problems.filter((i) => i.department === service.code)}
                      noun={["problème", "Nouveau problème"]}
                      withOther
                      add={(label) => addProblem(service.code, label)}
                      pending={pending}
                      change={change}
                    />
                  );
                })}
              </div>
            ) : (
              <p className="text-sm text-fg-secondary">Aucun service ne reçoit de demandes : activez-en un dans l’onglet Services.</p>
            )}
          </Panel>
        </>
      )}
    </PageStack>
  );
}

const ROOMS_FIRST = { tab: "rooms" };
const SERVICES_FIRST = { tab: "services" };

/** The services: add, rename, archive or restore; whether each receives requests. */
function ServicesPanel({ services, jobs, pending, change }: { services: Service[]; jobs: JobItem[]; pending: boolean; change: Change }) {
  const [adding, setAdding] = useState("");
  const open = services.filter((s) => !s.archived_at);
  const archived = services.filter((s) => s.archived_at).sort((a, b) => a.name.localeCompare(b.name, "fr"));
  return (
    <Panel
      title="Services"
      description="Chaque employé et chaque fonction appartiennent à un service. Ceux qui reçoivent les demandes sont proposés à la réception. Un service s’archive une fois vide ; ceux marqués d’un cadenas se renomment seulement."
      icon={<Users />}
    >
      <div className="flex max-w-3xl flex-col rounded-xl border border-border bg-surface-raised">
        <ul className="flex flex-col">
          {open.map((service) => (
            <ServiceRow key={service.code} service={service} fonctions={jobs.filter((j) => j.department === service.code && !j.archived_at).length} pending={pending} change={change} />
          ))}
        </ul>
        <form
          className="flex items-center gap-2 px-4 py-3"
          onSubmit={(e) => {
            e.preventDefault();
            change(() => addService(adding), `« ${adding.trim()} » ajouté. Ajoutez-lui ses fonctions (onglet Fonctions).`, () => setAdding(""));
          }}
        >
          <TextInput aria-label="Nouveau service" placeholder="Nouveau service" required minLength={2} maxLength={60} value={adding} onChange={(e) => setAdding(e.target.value)} className="h-10" />
          <Button type="submit" variant="secondary" size="touch" disabled={pending} leftIcon={<Plus className="size-4" aria-hidden />} className="shrink-0">
            Ajouter
          </Button>
        </form>
        {archived.length > 0 && (
          <details className="border-t border-border px-4 py-2.5">
            <summary className="cursor-pointer text-sm text-fg-secondary">Archivés ({archived.length})</summary>
            <ul className="mt-1 flex flex-col">
              {archived.map((service) => (
                <li key={service.code} className="flex min-h-11 items-center gap-2">
                  <span className="min-w-0 flex-1 text-sm text-fg-muted">{service.name}</span>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={pending}
                    onClick={() => change(() => setServiceArchived(service.code, false), `« ${service.name} » est de nouveau proposé.`)}
                    leftIcon={<ArchiveRestore className="size-4" aria-hidden />}
                  >
                    Rétablir
                  </Button>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    </Panel>
  );
}

function ServiceRow({ service, fonctions, pending, change }: { service: Service; fonctions: number; pending: boolean; change: Change }) {
  const id = useId();
  const Icon = departmentIcon(service.code);
  // the draft name, and the name the row showed when the field opened: what the save says it saw
  // (a live update may change `service.name` while the field is open)
  const [editing, setEditing] = useState<{ text: string; seen: string } | null>(null);
  return (
    // phone: name and actions on line 1, the switch on line 2 under the name; from sm: one row.
    // Every column is the same width on every row, so the rows line up.
    <li className="grid min-h-14 grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 border-b border-border-subtle px-4 py-2.5 sm:grid-cols-[auto_minmax(0,1fr)_auto_auto]">
      <span className="col-start-1 row-start-1 grid size-8 shrink-0 place-items-center rounded-md bg-surface-hover text-fg-muted">
        <Icon className="size-4" aria-hidden />
      </span>
      {editing !== null ? (
        <form
          className="col-span-2 col-start-2 row-start-1 flex min-w-0 items-center gap-1.5 sm:col-span-1"
          onSubmit={(e) => {
            e.preventDefault();
            change(() => renameService(service.code, editing.text, editing.seen), "Nom modifié.", () => setEditing(null));
          }}
        >
          <TextInput
            aria-label={`Nouveau nom de « ${service.name} »`}
            autoFocus
            required
            minLength={2}
            maxLength={60}
            value={editing.text}
            onChange={(e) => setEditing({ ...editing, text: e.target.value })}
            onKeyDown={(e) => {
              if (e.key === "Escape") setEditing(null);
            }}
            className="h-10 min-w-0 flex-1"
          />
          <Button type="submit" size="icon" variant="primary" disabled={pending} aria-label="Enregistrer le nom" title="Enregistrer">
            <Check className="size-4" aria-hidden />
          </Button>
          <Button type="button" size="icon" variant="ghost" onClick={() => setEditing(null)} aria-label="Annuler" title="Annuler">
            <X className="size-4" aria-hidden />
          </Button>
        </form>
      ) : (
        <span className="col-start-2 row-start-1 flex min-w-0 flex-col">
          <span id={id} className="truncate text-sm font-medium">
            {service.name}
          </span>
          <span className="flex flex-col text-xs text-fg-muted sm:flex-row sm:items-center sm:gap-1">
            {plural(fonctions, "fonction")}
            {service.system && (
              <>
                <span aria-hidden className="hidden sm:inline">
                  ·
                </span>
                {/* phone: its own line; from sm: after a dot */}
                <span className="inline-flex items-center gap-1 whitespace-nowrap">
                  <Lock className="size-3" aria-hidden /> utilisé par l’application
                </span>
              </>
            )}
          </span>
        </span>
      )}
      <label className="col-span-2 col-start-2 row-start-2 flex items-center justify-between gap-3 text-sm text-fg-secondary sm:col-span-1 sm:col-start-3 sm:row-start-1 sm:justify-end">
        <span>Reçoit les demandes</span>
        <Switch
          checked={service.receives_requests}
          disabled={pending}
          onCheckedChange={(on) =>
            change(() => setServiceReceivesRequests(service.code, on), on ? `${service.name} reçoit maintenant des demandes.` : `${service.name} ne reçoit plus de demandes.`)
          }
        />
      </label>
      {editing === null && (
      <span className="col-start-3 row-start-1 flex shrink-0 items-center sm:col-start-4">
        <Button size="icon-sm" variant="ghost" disabled={pending} onClick={() => setEditing({ text: service.name, seen: service.name })} aria-label={`Renommer « ${service.name} »`} title="Renommer">
          <Pencil className="size-4" aria-hidden />
        </Button>
        {/* a system service keeps the archive slot, locked: every row has the same columns */}
        <Button
          size="icon-sm"
          variant="ghost"
          disabled={pending || service.system}
          onClick={() => change(() => setServiceArchived(service.code, true), `« ${service.name} » n’est plus proposé (archivé).`)}
          aria-label={service.system ? `« ${service.name} » est utilisé par l’application : il ne peut pas être archivé` : `Archiver « ${service.name} »`}
          title={service.system ? "Utilisé par l’application : ne peut pas être archivé" : "Archiver"}
        >
          {service.system ? <Lock className="size-4" aria-hidden /> : <Archive className="size-4" aria-hidden />}
        </Button>
      </span>
      )}
    </li>
  );
}

/** The access a fonction gives, beside its name; « Administrateur »: shown, locked. */
function JobAccess({ job, pending, change }: { job: JobItem; pending: boolean; change: Change }) {
  if (job.locked) {
    return (
      <p className="flex h-9 items-center gap-1.5 px-3 text-xs text-fg-muted">
        <Lock className="size-3.5" aria-hidden />
        {ROLE_LABEL.admin} · protégé
      </p>
    );
  }
  const access = ACCESS_OPTIONS.some((o) => o.value === job.access_role) ? (job.access_role as Role) : "staff";
  return (
    <Select
      aria-label={`Accès donné par « ${job.label} »`}
      value={access}
      options={ACCESS_OPTIONS}
      disabled={pending}
      onChange={(value) => change(() => setJobAccess(job.id, value, job.access_role), `« ${job.label} » donne maintenant : ${ROLE_LABEL[value]}.`)}
      triggerClassName="h-9"
    />
  );
}

function SuggestionCard({ suggestion, services, days, pending, change }: { suggestion: OtherSuggestion; services: Service[]; days: number; pending: boolean; change: Change }) {
  const id = useId();
  const [label, setLabel] = useState(suggestion.existing?.label ?? suggestion.label);
  const [department, setDepartment] = useState(services.some((s) => s.code === suggestion.department) ? suggestion.department : (services[0]?.code ?? ""));
  const [chosen, setChosen] = useState<string[]>(suggestion.names.map((n) => n.text));
  const [move, setMove] = useState(true);
  const toggle = (text: string) => setChosen((c) => (c.includes(text) ? c.filter((t) => t !== text) : [...c, text]));
  const onto = suggestion.existing && suggestion.existing.department === department ? suggestion.existing : null;

  return (
    <form
      className="flex flex-col gap-3 rounded-xl border border-border bg-surface-raised p-4"
      aria-labelledby={`${id}-title`}
      onSubmit={(e) => {
        e.preventDefault();
        // the count the server moved: requests may have been written or edited since this screen loaded
        change(
          () => adoptOtherProblem({ department, label, names: chosen, move }),
          (res) => {
            const moved = (res.data as { moved?: number } | undefined)?.moved ?? 0;
            return moved ? `« ${label.trim()} » est dans la liste ; ${plural(moved, "demande déplacée", "demandes déplacées")}.` : `« ${label.trim()} » est dans la liste.`;
          }
        );
      }}
    >
      <p id={`${id}-title`} className="text-sm text-fg-secondary">
        <span className="font-semibold text-fg">{plural(suggestion.recent, "fois", "fois")}</span> en {days} jours
        {suggestion.total > suggestion.recent ? `, ${suggestion.total} en tout` : ""}
      </p>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <Field label="Nom dans la liste" htmlFor={`${id}-label`}>
          <TextInput id={`${id}-label`} required minLength={PROBLEM_LABEL_MIN} maxLength={PROBLEM_LABEL_MAX} value={label} onChange={(e) => setLabel(e.target.value)} />
        </Field>
        <Field label="Service" htmlFor={`${id}-dept`}>
          <Select id={`${id}-dept`} value={department} options={services.map((s) => ({ value: s.code, label: s.name }))} onChange={setDepartment} />
        </Field>
      </div>

      <fieldset className="flex flex-col gap-1">
        <legend className="mb-1 text-sm font-medium">Écrit en « {OTHER_PROBLEM_LABEL} »</legend>
        {suggestion.names.map((n) => (
          <label key={n.text} className="flex min-h-11 cursor-pointer items-center gap-3 text-sm">
            <input type="checkbox" checked={chosen.includes(n.text)} onChange={() => toggle(n.text)} className="focus-ring size-5 shrink-0 rounded border-border-strong accent-brand" />
            <span className="min-w-0 flex-1">« {n.text} »</span>
            <span className="shrink-0 tabular-nums text-fg-muted">{plural(n.count, "demande")}</span>
          </label>
        ))}
      </fieldset>

      <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm">
        <input type="checkbox" checked={move} onChange={(e) => setMove(e.target.checked)} className="focus-ring mt-0.5 size-5 shrink-0 rounded border-border-strong accent-brand" />
        <span>
          Déplacer les demandes cochées sur ce problème
          <span className="block text-xs text-fg-muted">Elles comptent alors avec lui dans les analyses ; les mots écrits restent dans le journal d’activité.</span>
        </span>
      </label>

      <Button type="submit" variant="primary" size="touch" disabled={pending || (move && !chosen.length) || !department} leftIcon={<Plus className="size-4" aria-hidden />} className="self-start">
        {onto ? `Déplacer sur « ${onto.label} »` : "Ajouter à la liste"}
      </Button>
    </form>
  );
}

function ItemList({
  title,
  icon,
  items,
  noun,
  withOther = false,
  withAccess = false,
  aside,
  moveTo,
  add,
  pending,
  change,
}: {
  title: string;
  icon: ReactNode;
  items: ProblemItem[];
  /** [what one item is, the placeholder of the add field] */
  /** Singular, placeholder, and the plural when it is not the singular + s. */
  noun: [string, string, string?];
  /** Show « Autre », always offered last (problems). */
  withOther?: boolean;
  /** The add form also asks for the access the new item gives (fonctions). */
  withAccess?: boolean;
  /** A setting shown with each active item, beside its name in a wide card (a fonction's access). */
  aside?: (item: ProblemItem) => ReactNode;
  /** The edit form also offers to move the item to another group (a fonction to another service). */
  moveTo?: { label: string; options: { value: string; label: string }[]; send: (id: number, group: string, seen: string) => Promise<Result> };
  add: (label: string, access?: Role) => Promise<Result>;
  pending: boolean;
  change: Change;
}) {
  const id = useId();
  const active = items.filter((i) => !i.archived_at).sort(byPosition);
  const archived = items.filter((i) => i.archived_at).sort((a, b) => a.label.localeCompare(b.label, "fr"));
  const [adding, setAdding] = useState("");
  const [access, setAccess] = useState<Role>("staff");
  // the draft, and the name and group the row showed when the form opened (`seen*`): what the save
  // says it saw, since a live update may change `item` while the form is open
  const [editing, setEditing] = useState<{ id: number; label: string; group: string; seenLabel: string; seenGroup: string } | null>(null);
  const [one, placeholder, many] = noun;

  /** Saves the edit form: the name if it changed, then the group if it changed. */
  const save = (item: ProblemItem, draft: { label: string; group: string; seenLabel: string; seenGroup: string }) => {
    const renamed = draft.label.trim() !== draft.seenLabel;
    const moved = Boolean(moveTo) && draft.group !== draft.seenGroup;
    if (!renamed && !moved) return setEditing(null);
    change(
      async () => {
        if (renamed) {
          const res = await renameListItem(item.id, draft.label, draft.seenLabel);
          if (!res.success || !moved) return res;
        }
        return moveTo!.send(item.id, draft.group, draft.seenGroup);
      },
      moved ? `« ${draft.label.trim()} » est maintenant dans ${moveTo!.options.find((o) => o.value === draft.group)?.label ?? draft.group}.` : "Nom modifié.",
      () => setEditing(null)
    );
  };

  return (
    <section className="@container flex flex-col rounded-xl border border-border bg-surface-raised" aria-labelledby={`${id}-title`}>
      <header className="flex items-center gap-2.5 border-b border-border px-4 py-3">
        <span className="grid size-8 shrink-0 place-items-center rounded-md bg-surface-hover text-fg-muted">{icon}</span>
        <h3 id={`${id}-title`} className="min-w-0 flex-1 truncate font-semibold">
          {title}
        </h3>
        <span className="text-xs tabular-nums text-fg-muted">{plural(active.length, one, many)}</span>
      </header>

      <ol className="flex flex-col">
        {active.map((item, n) => (
          <li key={item.id} className="border-b border-border-subtle px-4 py-1.5">
            {editing?.id === item.id ? (
              <form
                className="flex flex-col gap-2"
                onSubmit={(e) => {
                  e.preventDefault();
                  save(item, editing);
                }}
              >
                <TextInput
                  aria-label={`Nouveau nom de « ${item.label} »`}
                  autoFocus
                  required
                  minLength={PROBLEM_LABEL_MIN}
                  maxLength={PROBLEM_LABEL_MAX}
                  value={editing.label}
                  onChange={(e) => setEditing({ ...editing, label: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setEditing(null);
                  }}
                  className="h-10"
                />
                <span className="flex items-center gap-1">
                  {moveTo ? (
                    <Select
                      aria-label={`${moveTo.label} de « ${item.label} »`}
                      value={editing.group}
                      options={moveTo.options}
                      onChange={(group) => setEditing({ ...editing, group })}
                      className="min-w-0 flex-1"
                      triggerClassName="h-10"
                    />
                  ) : (
                    <span className="flex-1" />
                  )}
                  <Button type="submit" size="icon" variant="primary" disabled={pending} aria-label="Enregistrer" title="Enregistrer">
                    <Check className="size-4" aria-hidden />
                  </Button>
                  <Button type="button" size="icon" variant="ghost" onClick={() => setEditing(null)} aria-label="Annuler" title="Annuler">
                    <X className="size-4" aria-hidden />
                  </Button>
                </span>
              </form>
            ) : (
              // one line in a wide card: name, its setting (a fonction's access), the actions;
              // in a narrow one the setting goes under the name. Same columns on every row.
              <div className={cn("grid min-h-9 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-2 gap-y-1.5", aside && "@md:grid-cols-[minmax(0,1fr)_12.5rem_auto]")}>
                  <span className="col-start-1 row-start-1 min-w-0 text-sm font-medium">{item.label}</span>
                  {aside && <div className="col-span-2 row-start-2 max-w-56 @md:col-span-1 @md:col-start-2 @md:row-start-1 @md:max-w-none">{aside(item)}</div>}
                  <span className={cn("col-start-2 row-start-1 flex shrink-0 items-center", aside && "@md:col-start-3")}>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      disabled={pending || n === 0}
                      onClick={() => change(() => moveListItem(item.id, "up", active[n - 1].id), "Ordre modifié.")}
                      aria-label={`Monter « ${item.label} »`}
                      title="Monter"
                    >
                      <ArrowUp className="size-4" aria-hidden />
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      disabled={pending || n === active.length - 1}
                      onClick={() => change(() => moveListItem(item.id, "down", active[n + 1].id), "Ordre modifié.")}
                      aria-label={`Descendre « ${item.label} »`}
                      title="Descendre"
                    >
                      <ArrowDown className="size-4" aria-hidden />
                    </Button>
                    {/* a locked item keeps both slots, greyed: every row has the same columns */}
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      disabled={pending || locked(item)}
                      onClick={() => setEditing({ id: item.id, label: item.label, group: item.department ?? "", seenLabel: item.label, seenGroup: item.department ?? "" })}
                      aria-label={locked(item) ? `« ${item.label} » est protégé` : moveTo ? `Modifier « ${item.label} »` : `Renommer « ${item.label} »`}
                      title={locked(item) ? "Protégé" : moveTo ? "Modifier (nom, service)" : "Renommer"}
                    >
                      <Pencil className="size-4" aria-hidden />
                    </Button>
                    <Button
                      size="icon-sm"
                      variant="ghost"
                      disabled={pending || locked(item)}
                      onClick={() => change(() => setListItemArchived(item.id, true), `« ${item.label} » n’est plus proposé (archivé).`)}
                      aria-label={locked(item) ? `« ${item.label} » ne peut pas être archivé` : `Archiver « ${item.label} »`}
                      title={locked(item) ? "Protégé : ne peut pas être archivé" : "Archiver"}
                    >
                      {locked(item) ? <Lock className="size-4" aria-hidden /> : <Archive className="size-4" aria-hidden />}
                    </Button>
                  </span>
              </div>
            )}
          </li>
        ))}
        {withOther && (
          <li className="flex min-h-12 items-center gap-2 border-b border-border-subtle px-4 py-1.5 text-fg-muted">
            <CircleHelp className="size-4 shrink-0" aria-hidden />
            <span className="min-w-0 flex-1 text-sm">{OTHER_PROBLEM_LABEL}</span>
            <span className="text-right text-xs">toujours proposé, nom à préciser</span>
          </li>
        )}
      </ol>

      {/* name, access and « Ajouter » on one line, all 40px high, on the columns of the rows above (the actions are 4 × 2rem);
          a narrow card puts the access and the button under the name */}
      <form
        className={cn("flex flex-wrap items-center gap-2 px-4 py-3", withAccess && "@md:grid @md:grid-cols-[minmax(0,1fr)_12.5rem_8rem]")}
        onSubmit={(e) => {
          e.preventDefault();
          change(() => add(adding, withAccess ? access : undefined), `« ${adding.trim()} » ajouté.`, () => setAdding(""));
        }}
      >
        <TextInput
          aria-label={`${placeholder} (${title})`}
          placeholder={placeholder}
          required
          minLength={PROBLEM_LABEL_MIN}
          maxLength={PROBLEM_LABEL_MAX}
          value={adding}
          onChange={(e) => setAdding(e.target.value)}
          className="h-10 min-w-0 flex-[1_1_10rem]"
        />
        {withAccess && (
          <Select
            aria-label={`Accès donné par la nouvelle fonction (${title})`}
            value={access}
            options={ACCESS_OPTIONS}
            onChange={setAccess}
            className="w-auto min-w-0 flex-[1_1_8rem] @md:w-full"
            triggerClassName="h-10"
          />
        )}
        <Button type="submit" variant="secondary" size="touch" disabled={pending} leftIcon={<Plus className="size-4" aria-hidden />} className={cn("shrink-0", withAccess && "@md:w-full")}>
          Ajouter
        </Button>
      </form>

      {archived.length > 0 && (
        <details className="border-t border-border px-4 py-2.5">
          <summary className="cursor-pointer text-sm text-fg-secondary">Archivés ({archived.length})</summary>
          <ul className="mt-1 flex flex-col">
            {archived.map((item) => (
              <li key={item.id} className="flex min-h-11 items-center gap-2">
                <span className="min-w-0 flex-1 text-sm text-fg-muted">{item.label}</span>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={pending}
                  onClick={() => change(() => setListItemArchived(item.id, false), `« ${item.label} » est de nouveau proposé.`)}
                  leftIcon={<ArchiveRestore className="size-4" aria-hidden />}
                >
                  Rétablir
                </Button>
              </li>
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

/** « Administrateur »: shown, ordered, never renamed or archived. */
const locked = (item: ProblemItem) => (item as Partial<JobItem>).locked === true;
