"use client";

import { useId, useState, type ReactNode } from "react";
import { Archive, ArchiveRestore, ArrowDown, ArrowUp, BriefcaseBusiness, Building2, Check, CircleHelp, DoorOpen, ListChecks, Lock, Pencil, Plus, Sparkles, Users, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { AnimatedTabs } from "@/components/ui/animated-tabs";
import { Switch } from "@/components/ui/switch";
import { PageStack, Panel } from "@/components/features/Panel";
import { ToneBadge } from "@/components/features/StatusBadges";
import { Field, Select, TextInput } from "@/components/features/Forms";
import {
  addBlock,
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
import type { BlockItem, JobItem, Service } from "@/lib/lists";
import { ROLES, ROLE_LABEL, type Role } from "@/lib/roles";
import type { HotelRoom } from "@/utils/roomsData";
import { OTHER_PROBLEM_LABEL, PROBLEM_LABEL_MAX, PROBLEM_LABEL_MIN, byPosition, type OtherSuggestion, type ProblemItem } from "@/lib/problems";
import { InventoryClient } from "./InventoryClient";

type Result = { success: boolean; error?: string };
/** Runs one change, says how it went, and on success runs `after`. */
type Change = (send: () => Promise<Result>, done: string, after?: () => void) => void;

type TabId = "rooms" | "blocks" | "services" | "jobs" | "problems";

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
 * Items are added, renamed, reordered, archived (no longer offered; what already names
 * them keeps them) and restored. Each change is a server action; the page then shows
 * the saved lists.
 */
export function ConfigClient({
  rooms,
  problems,
  jobs,
  blocks,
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
  ];
  const [filters, setFilters] = useUrlFilters(rooms ? ROOMS_FIRST : SERVICES_FIRST);
  const tab = (tabs.some((t) => t.id === filters.tab) ? filters.tab : tabs[0].id) as TabId;
  const change: Change = (send, done, after) =>
    actions.run(async () => {
      const res = await send();
      if (!res.success) return actions.flash("danger", res.error || "La modification n’a pas été enregistrée.");
      actions.flash("success", done);
      after?.();
    });
  const open = services.filter((s) => !s.archived_at);
  const receiving = open.filter((s) => s.receives_requests);
  const pending = actions.isPending;

  return (
    <PageStack>
      <AnimatedTabs tabs={tabs} activeTab={tab} onChange={(id) => setFilters({ tab: id })} renderContent={false} tabsContainerClassName="self-start" />

      {tab === "rooms" && rooms ? (
        <InventoryClient rooms={rooms} />
      ) : tab === "blocks" ? (
        <Panel
          title="Blocs"
          description="Les blocs (ailes, bâtiments) où se trouvent les chambres, dans l’ordre du plan. Un bloc archivé n’est plus proposé pour une chambre ; les chambres qui y sont le gardent."
          icon={<Building2 />}
        >
          <div className="max-w-2xl">
            <ItemList title="Blocs de l’hôtel" icon={<Building2 className="size-4" aria-hidden />} items={blocks} noun={["bloc", "Nouveau bloc"]} add={addBlock} pending={pending} change={change} />
          </div>
        </Panel>
      ) : tab === "services" ? (
        <ServicesPanel services={services} jobs={jobs} pending={pending} change={change} />
      ) : tab === "jobs" ? (
        <Panel
          title="Fonctions"
          description="Les fonctions que les RH donnent à un employé, service par service : en ajoutant quelqu’un, on choisit son service, puis l’une de ses fonctions. Chaque fonction donne un accès à l’application. Changer l’accès d’une fonction vaut pour les personnes qui la reçoivent ensuite ; celles qui l’ont déjà gardent le leur (Comptes le change pour une personne). Une fonction archivée n’est plus proposée ; les employés qui l’ont la gardent."
          icon={<BriefcaseBusiness />}
        >
          <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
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
                  rowExtra={(item) => <JobControls job={item as JobItem} services={open} pending={pending} change={change} />}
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
            description={`Ce que la réception choisit quand elle signale un problème, service par service, dans cet ordre. « ${OTHER_PROBLEM_LABEL} » est toujours proposé en dernier, avec un nom à préciser. Un problème archivé n’est plus proposé ; les anciennes demandes le gardent. Les services qui reçoivent des demandes se choisissent dans l’onglet Services.`}
            icon={<ListChecks />}
          >
            {receiving.length ? (
              <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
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
      description="Les services de l’hôtel : chaque employé est dans l’un d’eux, et chaque fonction aussi. Ceux qui reçoivent des demandes sont proposés à la réception quand elle signale un problème. Un service archivé n’est plus proposé ; on ne peut l’archiver qu’une fois vide. Réception, Service technique et Gouvernance servent à l’application : on peut les renommer, pas les archiver."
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
  const [editing, setEditing] = useState<string | null>(null);
  return (
    <li className="flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 border-b border-border-subtle px-4 py-2">
      <span className="grid size-8 shrink-0 place-items-center rounded-md bg-surface-hover text-fg-muted">
        <Icon className="size-4" aria-hidden />
      </span>
      {editing !== null ? (
        <form
          className="flex min-w-0 flex-1 items-center gap-1.5"
          onSubmit={(e) => {
            e.preventDefault();
            change(() => renameService(service.code, editing), "Nom modifié.", () => setEditing(null));
          }}
        >
          <TextInput
            aria-label={`Nouveau nom de « ${service.name} »`}
            autoFocus
            required
            minLength={2}
            maxLength={60}
            value={editing}
            onChange={(e) => setEditing(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") setEditing(null);
            }}
            className="h-9"
          />
          <Button type="submit" size="icon-sm" variant="primary" disabled={pending} aria-label="Enregistrer le nom" title="Enregistrer">
            <Check className="size-4" aria-hidden />
          </Button>
          <Button type="button" size="icon-sm" variant="ghost" onClick={() => setEditing(null)} aria-label="Annuler" title="Annuler">
            <X className="size-4" aria-hidden />
          </Button>
        </form>
      ) : (
        <span className="flex min-w-0 flex-1 flex-col">
          <span id={id} className="truncate text-sm font-medium">
            {service.name}
          </span>
          <span className="text-xs text-fg-muted">{plural(fonctions, "fonction")}</span>
        </span>
      )}
      {service.system && (
        <ToneBadge tone="neutral" dot={false}>
          <Lock className="size-3" aria-hidden /> Utilisé par l’application
        </ToneBadge>
      )}
      <label className="flex items-center gap-2 text-sm text-fg-secondary">
        <span>Reçoit les demandes</span>
        <Switch
          checked={service.receives_requests}
          disabled={pending}
          onCheckedChange={(on) =>
            change(() => setServiceReceivesRequests(service.code, on), on ? `${service.name} reçoit maintenant des demandes.` : `${service.name} ne reçoit plus de demandes.`)
          }
        />
      </label>
      <span className="flex shrink-0 items-center">
        <Button size="icon-sm" variant="ghost" disabled={pending} onClick={() => setEditing(service.name)} aria-label={`Renommer « ${service.name} »`} title="Renommer">
          <Pencil className="size-4" aria-hidden />
        </Button>
        {!service.system && (
          <Button
            size="icon-sm"
            variant="ghost"
            disabled={pending}
            onClick={() => change(() => setServiceArchived(service.code, true), `« ${service.name} » n’est plus proposé (archivé).`)}
            aria-label={`Archiver « ${service.name} »`}
            title="Archiver"
          >
            <Archive className="size-4" aria-hidden />
          </Button>
        )}
      </span>
    </li>
  );
}

/** A fonction's access and service, or « protégé » for « Administrateur ». */
function JobControls({ job, services, pending, change }: { job: JobItem; services: Service[]; pending: boolean; change: Change }) {
  if (job.locked) {
    return (
      <span className="flex items-center gap-1.5 text-xs text-fg-muted">
        <Lock className="size-3.5" aria-hidden />
        {ROLE_LABEL.admin} · protégé
      </span>
    );
  }
  const access = ACCESS_OPTIONS.some((o) => o.value === job.access_role) ? (job.access_role as Role) : "staff";
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <Select
        size="sm"
        aria-label={`Accès donné par « ${job.label} »`}
        value={access}
        options={ACCESS_OPTIONS}
        disabled={pending}
        onChange={(value) => change(() => setJobAccess(job.id, value), `« ${job.label} » donne maintenant : ${ROLE_LABEL[value]}.`)}
      />
      <Select
        size="sm"
        aria-label={`Service de « ${job.label} »`}
        value={job.department ?? ""}
        options={services.map((s) => ({ value: s.code, label: s.name }))}
        disabled={pending}
        onChange={(value) => change(() => moveJobToService(job.id, value), `« ${job.label} » est maintenant une fonction de ${services.find((s) => s.code === value)?.name ?? value}.`)}
      />
    </span>
  );
}

function SuggestionCard({ suggestion, services, days, pending, change }: { suggestion: OtherSuggestion; services: Service[]; days: number; pending: boolean; change: Change }) {
  const id = useId();
  const [label, setLabel] = useState(suggestion.existing?.label ?? suggestion.label);
  const [department, setDepartment] = useState(services.some((s) => s.code === suggestion.department) ? suggestion.department : (services[0]?.code ?? ""));
  const [chosen, setChosen] = useState<string[]>(suggestion.names.map((n) => n.text));
  const [move, setMove] = useState(true);
  const toggle = (text: string) => setChosen((c) => (c.includes(text) ? c.filter((t) => t !== text) : [...c, text]));
  const moving = move ? suggestion.names.filter((n) => chosen.includes(n.text)).reduce((sum, n) => sum + n.count, 0) : 0;
  const onto = suggestion.existing && suggestion.existing.department === department ? suggestion.existing : null;

  return (
    <form
      className="flex flex-col gap-3 rounded-xl border border-border bg-surface-raised p-4"
      aria-labelledby={`${id}-title`}
      onSubmit={(e) => {
        e.preventDefault();
        change(
          () => adoptOtherProblem({ department, label, names: chosen, move }),
          moving ? `« ${label.trim()} » est dans la liste ; ${plural(moving, "demande déplacée", "demandes déplacées")}.` : `« ${label.trim()} » est dans la liste.`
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
  rowExtra,
  add,
  pending,
  change,
}: {
  title: string;
  icon: ReactNode;
  items: ProblemItem[];
  /** [what one item is, the placeholder of the add field] */
  noun: [string, string];
  /** Show « Autre », always offered last (problems). */
  withOther?: boolean;
  /** The add form also asks for the access the new item gives (fonctions). */
  withAccess?: boolean;
  /** More controls on each active item's row (a fonction's access and service). */
  rowExtra?: (item: ProblemItem) => ReactNode;
  add: (label: string, access?: Role) => Promise<Result>;
  pending: boolean;
  change: Change;
}) {
  const id = useId();
  const active = items.filter((i) => !i.archived_at).sort(byPosition);
  const archived = items.filter((i) => i.archived_at).sort((a, b) => a.label.localeCompare(b.label, "fr"));
  const [adding, setAdding] = useState("");
  const [access, setAccess] = useState<Role>("staff");
  const [editing, setEditing] = useState<{ id: number; label: string } | null>(null);
  const [one, placeholder] = noun;

  return (
    <section className="flex flex-col rounded-xl border border-border bg-surface-raised" aria-labelledby={`${id}-title`}>
      <header className="flex items-center gap-2.5 border-b border-border px-4 py-3">
        <span className="grid size-8 shrink-0 place-items-center rounded-md bg-surface-hover text-fg-muted">{icon}</span>
        <h3 id={`${id}-title`} className="min-w-0 flex-1 truncate font-semibold">
          {title}
        </h3>
        <span className="text-xs tabular-nums text-fg-muted">{plural(active.length, one)}</span>
      </header>

      <ol className="flex flex-col">
        {active.map((item, n) => (
          <li key={item.id} className="flex min-h-12 flex-wrap items-center gap-x-2 gap-y-1 border-b border-border-subtle px-4 py-1.5">
            {editing?.id === item.id ? (
              <form
                className="flex min-w-0 flex-1 items-center gap-1.5"
                onSubmit={(e) => {
                  e.preventDefault();
                  change(() => renameListItem(item.id, editing.label), "Nom modifié.", () => setEditing(null));
                }}
              >
                <TextInput
                  aria-label={`Nouveau nom de « ${item.label} »`}
                  autoFocus
                  required
                  minLength={PROBLEM_LABEL_MIN}
                  maxLength={PROBLEM_LABEL_MAX}
                  value={editing.label}
                  onChange={(e) => setEditing({ id: item.id, label: e.target.value })}
                  onKeyDown={(e) => {
                    if (e.key === "Escape") setEditing(null);
                  }}
                  className="h-9"
                />
                <Button type="submit" size="icon-sm" variant="primary" disabled={pending} aria-label="Enregistrer le nom" title="Enregistrer">
                  <Check className="size-4" aria-hidden />
                </Button>
                <Button type="button" size="icon-sm" variant="ghost" onClick={() => setEditing(null)} aria-label="Annuler" title="Annuler">
                  <X className="size-4" aria-hidden />
                </Button>
              </form>
            ) : (
              <>
                <span className="w-6 shrink-0 text-xs tabular-nums text-fg-muted">{n + 1}.</span>
                <span className="min-w-0 flex-1 text-sm">{item.label}</span>
                {rowExtra?.(item)}
                <span className="flex shrink-0 items-center">
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    disabled={pending || n === 0}
                    onClick={() => change(() => moveListItem(item.id, "up"), "Ordre modifié.")}
                    aria-label={`Monter « ${item.label} »`}
                    title="Monter"
                  >
                    <ArrowUp className="size-4" aria-hidden />
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    disabled={pending || n === active.length - 1}
                    onClick={() => change(() => moveListItem(item.id, "down"), "Ordre modifié.")}
                    aria-label={`Descendre « ${item.label} »`}
                    title="Descendre"
                  >
                    <ArrowDown className="size-4" aria-hidden />
                  </Button>
                  {!locked(item) && (
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    disabled={pending}
                    onClick={() => setEditing({ id: item.id, label: item.label })}
                    aria-label={`Renommer « ${item.label} »`}
                    title="Renommer"
                  >
                    <Pencil className="size-4" aria-hidden />
                  </Button>
                  )}
                  {!locked(item) && (
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    disabled={pending}
                    onClick={() => change(() => setListItemArchived(item.id, true), `« ${item.label} » n’est plus proposé (archivé).`)}
                    aria-label={`Archiver « ${item.label} »`}
                    title="Archiver"
                  >
                    <Archive className="size-4" aria-hidden />
                  </Button>
                  )}
                </span>
              </>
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

      <form
        className="flex flex-wrap items-center gap-2 px-4 py-3 sm:flex-nowrap"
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
          className="h-10"
        />
        {withAccess && <Select size="sm" aria-label={`Accès donné par la nouvelle fonction (${title})`} value={access} options={ACCESS_OPTIONS} onChange={setAccess} />}
        <Button type="submit" variant="secondary" size="touch" disabled={pending} leftIcon={<Plus className="size-4" aria-hidden />} className="shrink-0">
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
