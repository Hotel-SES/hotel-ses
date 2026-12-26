"use client";

import { useId, useState, type ReactNode } from "react";
import { Archive, ArrowDown, ArrowUp, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { TabBar } from "@/components/ui/tab-bar";
import { ResponsiveSheet } from "@/components/app/ResponsiveSheet";
import { Archived, Card, CardGrid, Line, Lines, Section } from "@/components/features/PageParts";
import { PageStack } from "@/components/features/Panel";
import { Field, Select, TextInput } from "@/components/features/Forms";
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
  setDeadline,
  setJobAccess,
  setListItemArchived,
  setProblemDeadline,
  setServiceArchived,
  setServiceReceivesRequests,
} from "@/app/list-actions";
import { useActions } from "@/hooks/useActions";
import { useUrlFilters } from "@/hooks/useUrlFilters";
import { DEADLINE_PRIORITY, deadlineChoices, deadlineName, delayLabel, type DeadlineKey, type Deadlines } from "@/lib/deadlines";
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

type TabId = "problems" | "deadlines" | "services" | "jobs" | "rooms" | "blocks" | "channels";

const CONFIG_FILTERS = { tab: "problems" };

/** The accesses a fonction may give: every one but the administrator's (« Administrateur » only). */
const ACCESS_OPTIONS = ROLES.filter((r) => r !== "admin").map((r) => ({ value: r, label: ROLE_LABEL[r] }));

const COLUMNS = "grid grid-cols-1 items-start gap-x-8 gap-y-6 lg:grid-cols-2";

/**
 * « Configuration »: how the hotel is set up, one tab each, as simple lists. A tap on a
 * line opens what can be changed. Items are archived, never deleted: what already names
 * them keeps them. Chambres and Blocs are the admin's; « Administrateur » is locked.
 */
export function ConfigClient({
  rooms,
  problems,
  jobs,
  blocks,
  channels,
  services,
  deadlines,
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
  deadlines: Deadlines;
  suggestions: OtherSuggestion[];
  suggestDays: number;
  suggestMin: number;
}) {
  const actions = useActions();
  const tabs: { id: TabId; label: string; badge?: number }[] = [
    { id: "problems", label: "Problèmes", badge: suggestions.length },
    { id: "deadlines", label: "Délais" },
    { id: "services", label: "Services" },
    { id: "jobs", label: "Fonctions" },
    ...(rooms ? [{ id: "rooms" as const, label: "Chambres" }, { id: "blocks" as const, label: "Blocs" }] : []),
    { id: "channels", label: "Canaux" },
  ];
  const [filters, setFilters] = useUrlFilters(CONFIG_FILTERS);
  const tab = tabs.find((t) => t.id === filters.tab)?.id ?? "problems";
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
      <TabBar<TabId> label="Configuration" tabs={tabs} value={tab} onChange={(id) => setFilters({ tab: id })} />

      {tab === "rooms" && rooms ? (
        <InventoryClient rooms={rooms} />
      ) : tab === "deadlines" ? (
        <DeadlineLists deadlines={deadlines} problems={problems} services={receiving} pending={pending} change={change} />
      ) : tab === "blocks" ? (
        <ItemList title="Blocs" items={blocks} noun="bloc" add={addBlock} pending={pending} change={change} />
      ) : tab === "channels" ? (
        <ItemList title="Canaux marketing" items={channels} noun="canal" add={addChannel} pending={pending} change={change} />
      ) : tab === "services" ? (
        <ServiceList services={services} jobs={jobs} pending={pending} change={change} />
      ) : tab === "jobs" ? (
        <div className={COLUMNS}>
          {open.map((service) => (
            <ItemList
              key={service.code}
              title={service.name}
              items={jobs.filter((j) => j.department === service.code)}
              noun="fonction"
              feminine
              add={(label, access) => addJob(label, service.code, access ?? "staff")}
              access={{ of: (item) => (item as JobItem).access_role as Role, send: setJobAccess }}
              moveTo={{ label: "Service", options: open.map((s) => ({ value: s.code, label: s.name })), send: moveJobToService }}
              pending={pending}
              change={change}
            />
          ))}
        </div>
      ) : (
        <>
          {suggestions.length > 0 && <Suggestions suggestions={suggestions} services={receiving} days={suggestDays} min={suggestMin} pending={pending} change={change} />}
          {receiving.length ? (
            <div className={COLUMNS}>
              {receiving.map((service) => (
                <ItemList
                  key={service.code}
                  title={service.name}
                  items={problems.filter((i) => i.department === service.code)}
                  noun="problème"
                  add={(label) => addProblem(service.code, label)}
                  pending={pending}
                  change={change}
                />
              ))}
            </div>
          ) : (
            <p className="text-sm text-fg-muted">Aucun service ne reçoit de requêtes : activez-en un dans l’onglet Services.</p>
          )}
        </>
      )}
    </PageStack>
  );
}

/** « + Ajouter » beside a list's title. */
function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <Button variant="outline" size="touch" onClick={onClick} aria-label={label} leftIcon={<Plus className="size-4" aria-hidden />}>
      Ajouter
    </Button>
  );
}

/** The form of a sheet: its fields, then « Enregistrer » at full width, then the other things to do. */
function SheetForm({ submit, disabled, onSubmit, children, more }: { submit: string; disabled: boolean; onSubmit: () => void; children: ReactNode; more?: ReactNode }) {
  return (
    <div className="flex flex-col gap-4">
      <form
        className="flex flex-col gap-4"
        onSubmit={(e) => {
          e.preventDefault();
          onSubmit();
        }}
      >
        {children}
        <Button type="submit" variant="primary" size="lg" className="w-full justify-center" disabled={disabled}>
          {submit}
        </Button>
      </form>
      {more}
    </div>
  );
}

function ArchiveButton({ disabled, onClick }: { disabled: boolean; onClick: () => void }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Button variant="outline" size="lg" className="w-full justify-center" disabled={disabled} onClick={onClick} leftIcon={<Archive className="size-4" aria-hidden />}>
        Archiver
      </Button>
      <p className="text-center text-xs text-fg-muted">N’est plus proposé ; ce qui l’utilise déjà le garde.</p>
    </div>
  );
}

const PRIORITY_KEYS = Object.keys(DEADLINE_PRIORITY) as (keyof typeof DEADLINE_PRIORITY)[];

/** The time at the end of a line. */
const Delay = ({ minutes }: { minutes: number }) => <span className="shrink-0 text-sm font-semibold tabular-nums">{delayLabel(minutes)}</span>;

/** « Délais »: the time to resolve a request, by priority or for one problem, and when the direction hears of a late one. */
function DeadlineLists({ deadlines, problems, services, pending, change }: { deadlines: Deadlines; problems: ProblemItem[]; services: Service[]; pending: boolean; change: Change }) {
  const [openKey, setOpenKey] = useState<DeadlineKey | null>(null);
  const [openId, setOpenId] = useState<number | null>(null);
  const [adding, setAdding] = useState(false);
  const minutesOf = new Map(deadlines.problems.map((p) => [p.id, p.minutes]));
  // in the order of the « Problèmes » tab
  const offered = services.flatMap((service) => problems.filter((p) => p.department === service.code && !p.archived_at).sort(byPosition).map((p) => ({ ...p, service: service.name })));
  const own = offered.filter((p) => minutesOf.has(p.id));
  const opened = own.find((p) => p.id === openId);
  const line = (key: DeadlineKey, title: string, detail?: string) => <Line key={key} title={title} detail={detail} trailing={<Delay minutes={deadlines[key]} />} onClick={() => setOpenKey(key)} chevron />;

  return (
    <>
      <Section title="Par priorité">
        <Lines>{PRIORITY_KEYS.map((key) => line(key, deadlineName(key)))}</Lines>
      </Section>
      <Section title="Par problème" count={own.length} action={own.length < offered.length && <AddButton label="Ajouter le délai d’un problème" onClick={() => setAdding(true)} />}>
        <p className="mb-2 text-sm text-fg-muted">{own.length ? "Remplace le délai « Normale » pour ces problèmes." : "Aucun : chaque problème suit sa priorité."}</p>
        {own.length > 0 && (
          <Lines>
            {own.map((p) => (
              <Line key={p.id} title={p.label} detail={p.service} trailing={<Delay minutes={minutesOf.get(p.id)!} />} onClick={() => setOpenId(p.id)} chevron />
            ))}
          </Lines>
        )}
      </Section>
      <Section title={deadlineName("direction")}>
        <Lines>{line("direction", "Après le délai", "Le chef du service, lui, dès le retard")}</Lines>
      </Section>

      <ResponsiveSheet open={openKey !== null} onOpenChange={(o) => !o && setOpenKey(null)} title={openKey ? deadlineName(openKey) : ""}>
        {openKey && (
          <DeadlineForm
            key={openKey}
            current={deadlines[openKey]}
            choices={deadlineChoices(openKey, deadlines, deadlines[openKey])}
            pending={pending}
            onSubmit={(minutes, seen) => change(() => setDeadline(openKey, minutes, seen), `${deadlineName(openKey)} : ${delayLabel(minutes)}.`, () => setOpenKey(null))}
          />
        )}
      </ResponsiveSheet>
      <ResponsiveSheet open={opened !== undefined} onOpenChange={(o) => !o && setOpenId(null)} title={opened?.label ?? ""} description={opened?.service}>
        {opened && (
          <DeadlineForm
            key={opened.id}
            current={minutesOf.get(opened.id)!}
            choices={deadlineChoices("problem", deadlines, minutesOf.get(opened.id))}
            pending={pending}
            onSubmit={(minutes, seen) => change(() => setProblemDeadline(opened.id, minutes, seen), `« ${opened.label} » : ${delayLabel(minutes)}.`, () => setOpenId(null))}
            more={(seen) => (
              <div className="flex flex-col gap-1.5">
                <Button variant="outline" size="lg" className="w-full justify-center" disabled={pending} onClick={() => change(() => setProblemDeadline(opened.id, null, seen), `« ${opened.label} » suit de nouveau la priorité.`, () => setOpenId(null))}>
                  Retirer
                </Button>
                <p className="text-center text-xs text-fg-muted">Le délai « Normale » ({delayLabel(deadlines.standard)}) s’appliquera.</p>
              </div>
            )}
          />
        )}
      </ResponsiveSheet>
      <ResponsiveSheet open={adding} onOpenChange={setAdding} title="Délai d’un problème">
        <ProblemDeadlineForm
          problems={offered.filter((p) => !minutesOf.has(p.id))}
          choices={deadlineChoices("problem", deadlines)}
          pending={pending}
          onSubmit={(problem, minutes) => change(() => setProblemDeadline(problem.id, minutes, null), `« ${problem.label} » : ${delayLabel(minutes)}.`, () => setAdding(false))}
        />
      </ResponsiveSheet>
    </>
  );
}

const delayOptions = (choices: number[]) => choices.map((m) => ({ value: String(m), label: delayLabel(m) }));

/** Changes one time. `seen` is the one shown when the sheet opened, since a live update may change `current` meanwhile. */
function DeadlineForm({ current, choices, pending, onSubmit, more }: { current: number; choices: number[]; pending: boolean; onSubmit: (minutes: number, seen: number) => void; more?: (seen: number) => ReactNode }) {
  const id = useId();
  const [seen] = useState(current);
  const [minutes, setMinutes] = useState(String(current));
  return (
    <SheetForm submit="Enregistrer" disabled={pending || Number(minutes) === seen} onSubmit={() => onSubmit(Number(minutes), seen)} more={more?.(seen)}>
      <Field label="Délai" htmlFor={id}>
        <Select id={id} value={minutes} options={delayOptions(choices)} onChange={setMinutes} />
      </Field>
    </SheetForm>
  );
}

function ProblemDeadlineForm({ problems, choices, pending, onSubmit }: { problems: (ProblemItem & { service: string })[]; choices: number[]; pending: boolean; onSubmit: (problem: ProblemItem, minutes: number) => void }) {
  const id = useId();
  const [chosen, setChosen] = useState("");
  const [minutes, setMinutes] = useState("");
  const problem = problems.find((p) => String(p.id) === chosen);
  return (
    <SheetForm submit="Ajouter" disabled={pending || !problem || !minutes} onSubmit={() => problem && onSubmit(problem, Number(minutes))}>
      <Field label="Problème" htmlFor={`${id}-problem`}>
        <Select id={`${id}-problem`} value={chosen} placeholder="Choisir" options={problems.map((p) => ({ value: String(p.id), label: p.label, description: p.service }))} onChange={setChosen} />
      </Field>
      <Field label="Délai" htmlFor={`${id}-minutes`}>
        <Select id={`${id}-minutes`} value={minutes} placeholder="Choisir" options={delayOptions(choices)} onChange={setMinutes} />
      </Field>
    </SheetForm>
  );
}

function ServiceList({ services, jobs, pending, change }: { services: Service[]; jobs: JobItem[]; pending: boolean; change: Change }) {
  const [adding, setAdding] = useState(false);
  const [openCode, setOpenCode] = useState<string | null>(null);
  const open = services.filter((s) => !s.archived_at);
  const archived = services.filter((s) => s.archived_at).sort((a, b) => a.name.localeCompare(b.name, "fr"));
  const opened = open.find((s) => s.code === openCode);
  return (
    <Section title="Services" count={open.length} action={<AddButton label="Ajouter un service" onClick={() => setAdding(true)} />}>
      <Lines className="lg:grid lg:grid-cols-2 lg:gap-x-8">
        {open.map((service) => (
          <Line
            key={service.code}
            title={service.name}
            detail={[plural(jobs.filter((j) => j.department === service.code && !j.archived_at).length, "fonction"), service.receives_requests && "reçoit les requêtes"].filter(Boolean).join(" · ")}
            onClick={() => setOpenCode(service.code)}
            chevron
          />
        ))}
      </Lines>
      <Archived items={archived} id={(s) => s.code} name={(s) => s.name} pending={pending} onRestore={(s) => change(() => setServiceArchived(s.code, false), `« ${s.name} » est de nouveau proposé.`)} />

      <ResponsiveSheet open={opened !== undefined} onOpenChange={(o) => !o && setOpenCode(null)} title={opened?.name ?? ""}>
        {opened && <ServiceSheet key={opened.code} service={opened} pending={pending} change={change} close={() => setOpenCode(null)} />}
      </ResponsiveSheet>
      <ResponsiveSheet open={adding} onOpenChange={setAdding} title="Nouveau service">
        <NameForm
          pending={pending}
          onSubmit={(name) => change(() => addService(name), `« ${name} » ajouté. Ajoutez-lui ses fonctions (onglet Fonctions).`, () => setAdding(false))}
        />
      </ResponsiveSheet>
    </Section>
  );
}

function ServiceSheet({ service, pending, change, close }: { service: Service; pending: boolean; change: Change; close: () => void }) {
  const id = useId();
  // as shown when the sheet opened: what the save says it saw, since a live update may change `service` meanwhile
  const [seen] = useState({ name: service.name, receives: service.receives_requests });
  const [name, setName] = useState(seen.name);
  const [receives, setReceives] = useState(seen.receives);
  const renamed = name.trim() !== seen.name;
  const switched = receives !== seen.receives;
  return (
    <SheetForm
      submit="Enregistrer"
      disabled={pending || !(renamed || switched)}
      onSubmit={() =>
        change(
          async () => {
            if (renamed) {
              const res = await renameService(service.code, name, seen.name);
              if (!res.success || !switched) return res;
            }
            return setServiceReceivesRequests(service.code, receives);
          },
          `« ${name.trim()} » est enregistré.`,
          close
        )
      }
      more={
        service.system ? (
          <p className="text-center text-xs text-fg-muted">Utilisé par l’application : ne peut pas être archivé.</p>
        ) : (
          <ArchiveButton disabled={pending} onClick={() => change(() => setServiceArchived(service.code, true), `« ${service.name} » n’est plus proposé (archivé).`, close)} />
        )
      }
    >
      <Field label="Nom" htmlFor={`${id}-name`}>
        <TextInput id={`${id}-name`} required minLength={2} maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <label className="flex min-h-11 items-center justify-between gap-3 text-sm font-medium">
        Reçoit les requêtes
        <Switch checked={receives} disabled={pending} onCheckedChange={setReceives} />
      </label>
    </SheetForm>
  );
}

/** Adds an item by its name, and for a fonction the access it gives. */
function NameForm({ withAccess = false, pending, onSubmit }: { withAccess?: boolean; pending: boolean; onSubmit: (name: string, access: Role) => void }) {
  const id = useId();
  const [name, setName] = useState("");
  const [access, setAccess] = useState<Role>("staff");
  return (
    <SheetForm submit="Ajouter" disabled={pending} onSubmit={() => onSubmit(name.trim(), access)}>
      <Field label="Nom" htmlFor={`${id}-name`}>
        <TextInput id={`${id}-name`} autoFocus required minLength={2} maxLength={PROBLEM_LABEL_MAX} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      {withAccess && (
        <Field label="Accès" htmlFor={`${id}-access`}>
          <Select id={`${id}-access`} value={access} options={ACCESS_OPTIONS} onChange={setAccess} />
        </Field>
      )}
    </SheetForm>
  );
}

interface ListRules {
  /** What one item is: « problème ». */
  noun: string;
  feminine?: boolean;
  /** The access each item gives (fonctions). */
  access?: { of: (item: ProblemItem) => Role; send: (id: number, access: Role, seen: Role) => Promise<Result> };
  /** The groups an item may move to (a fonction to another service). */
  moveTo?: { label: string; options: { value: string; label: string }[]; send: (id: number, group: string, seen: string) => Promise<Result> };
  pending: boolean;
  change: Change;
}

function ItemList({ title, items, add, ...rules }: ListRules & { title: string; items: ProblemItem[]; add: (label: string, access?: Role) => Promise<Result> }) {
  const { noun, feminine, access, pending, change } = rules;
  const active = items.filter((i) => !i.archived_at).sort(byPosition);
  const archived = items.filter((i) => i.archived_at).sort((a, b) => a.label.localeCompare(b.label, "fr"));
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<number | null>(null);
  const opened = active.find((i) => i.id === openId);

  return (
    <Section title={title} count={active.length} action={<AddButton label={`Ajouter : ${noun} (${title})`} onClick={() => setAdding(true)} />}>
      {active.length > 0 ? (
        <Lines>
          {active.map((item) => (
            <Line key={item.id} title={item.label} detail={access && ROLE_LABEL[access.of(item)]} onClick={() => setOpenId(item.id)} chevron />
          ))}
        </Lines>
      ) : (
        <p className="text-sm text-fg-muted">Rien pour l’instant.</p>
      )}
      <Archived items={archived} id={(i) => i.id} name={(i) => i.label} pending={pending} onRestore={(i) => change(() => setListItemArchived(i.id, false), `« ${i.label} » est de nouveau proposé.`)} />

      <ResponsiveSheet open={opened !== undefined} onOpenChange={(o) => !o && setOpenId(null)} title={opened?.label ?? ""} description={title}>
        {opened && <ItemSheet key={opened.id} item={opened} active={active} close={() => setOpenId(null)} {...rules} />}
      </ResponsiveSheet>
      <ResponsiveSheet open={adding} onOpenChange={setAdding} title={`${feminine ? "Nouvelle" : "Nouveau"} ${noun}`} description={title}>
        <NameForm withAccess={access !== undefined} pending={pending} onSubmit={(name, role) => change(() => add(name, access && role), `« ${name} » ajouté.`, () => setAdding(false))} />
      </ResponsiveSheet>
    </Section>
  );
}

function ItemSheet({ item, active, access, moveTo, pending, change, close }: ListRules & { item: ProblemItem; active: ProblemItem[]; close: () => void }) {
  const id = useId();
  // as shown when the sheet opened: what the save says it saw, since a live update may change `item` meanwhile
  const [seen] = useState({ label: item.label, group: item.department ?? "", access: access?.of(item) ?? "staff" });
  const [label, setLabel] = useState(seen.label);
  const [group, setGroup] = useState(seen.group);
  const [role, setRole] = useState<Role>(seen.access);
  const n = active.findIndex((i) => i.id === item.id);
  const fixed = (item as Partial<JobItem>).locked === true;

  const steps: (() => Promise<Result>)[] = [
    ...(label.trim() !== seen.label ? [() => renameListItem(item.id, label, seen.label)] : []),
    ...(access && role !== seen.access ? [() => access.send(item.id, role, seen.access)] : []),
    ...(moveTo && group !== seen.group ? [() => moveTo.send(item.id, group, seen.group)] : []),
  ];
  const save = () =>
    change(
      async () => {
        let res: Result = { success: true };
        for (const step of steps) {
          res = await step();
          if (!res.success) return res;
        }
        return res;
      },
      `« ${label.trim()} » est enregistré.`,
      close
    );

  const order = (
    <div className="grid grid-cols-2 gap-2">
      <Button variant="outline" size="lg" className="justify-center" disabled={pending || n <= 0} onClick={() => change(() => moveListItem(item.id, "up", active[n - 1].id), "Ordre modifié.")} leftIcon={<ArrowUp className="size-4" aria-hidden />}>
        Monter
      </Button>
      <Button variant="outline" size="lg" className="justify-center" disabled={pending || n === active.length - 1} onClick={() => change(() => moveListItem(item.id, "down", active[n + 1].id), "Ordre modifié.")} leftIcon={<ArrowDown className="size-4" aria-hidden />}>
        Descendre
      </Button>
    </div>
  );
  const place = (
    <p className="text-sm text-fg-muted" aria-live="polite">
      Position {n + 1} sur {active.length}
    </p>
  );
  if (fixed)
    return (
      <div className="flex flex-col gap-4">
        <p className="text-sm text-fg-muted">Protégé : seul son ordre dans la liste change.</p>
        {place}
        {order}
      </div>
    );
  return (
    <SheetForm
      submit="Enregistrer"
      disabled={pending || !steps.length}
      onSubmit={save}
      more={
        <>
          <div className="flex flex-col gap-2 border-t border-border pt-4">
            {place}
            {order}
          </div>
          <ArchiveButton disabled={pending} onClick={() => change(() => setListItemArchived(item.id, true), `« ${item.label} » n’est plus proposé (archivé).`, close)} />
        </>
      }
    >
      <Field label="Nom" htmlFor={`${id}-label`}>
        <TextInput id={`${id}-label`} required minLength={PROBLEM_LABEL_MIN} maxLength={PROBLEM_LABEL_MAX} value={label} onChange={(e) => setLabel(e.target.value)} />
      </Field>
      {moveTo && (
        <Field label={moveTo.label} htmlFor={`${id}-group`}>
          <Select id={`${id}-group`} value={group} options={moveTo.options} onChange={setGroup} />
        </Field>
      )}
      {access && (
        <Field label="Accès" htmlFor={`${id}-access`} hint="Pour les prochaines personnes ; Comptes le change pour une personne.">
          <Select id={`${id}-access`} value={role} options={ACCESS_OPTIONS} onChange={setRole} />
        </Field>
      )}
    </SheetForm>
  );
}

/** The « Autre » that keep coming back, to add to the list. */
function Suggestions({ suggestions, services, days, min, pending, change }: { suggestions: OtherSuggestion[]; services: Service[]; days: number; min: number; pending: boolean; change: Change }) {
  const [openKey, setOpenKey] = useState<string | null>(null);
  const opened = suggestions.find((s) => s.key === openKey);
  return (
    <Section title="À ajouter à la liste ?" count={suggestions.length}>
      <CardGrid>
        {suggestions.map((s) => (
          <Card key={s.key} onClick={() => setOpenKey(s.key)}>
            <span className="font-medium">{s.existing?.label ?? s.label}</span>
            <span className="mt-0.5 text-sm text-fg-muted">
              {plural(s.recent, "fois", "fois")} en {days} jours
            </span>
          </Card>
        ))}
      </CardGrid>
      <ResponsiveSheet
        open={opened !== undefined}
        onOpenChange={(o) => !o && setOpenKey(null)}
        title={opened?.existing?.label ?? opened?.label ?? ""}
        description={`Écrit en « ${OTHER_PROBLEM_LABEL} » ${min} fois ou plus en ${days} jours.`}
      >
        {opened && <SuggestionForm key={opened.key} suggestion={opened} services={services} pending={pending} change={change} close={() => setOpenKey(null)} />}
      </ResponsiveSheet>
    </Section>
  );
}

function SuggestionForm({ suggestion, services, pending, change, close }: { suggestion: OtherSuggestion; services: Service[]; pending: boolean; change: Change; close: () => void }) {
  const id = useId();
  const [label, setLabel] = useState(suggestion.existing?.label ?? suggestion.label);
  const [department, setDepartment] = useState(services.some((s) => s.code === suggestion.department) ? suggestion.department : (services[0]?.code ?? ""));
  const [chosen, setChosen] = useState<string[]>(suggestion.names.map((n) => n.text));
  const [move, setMove] = useState(true);
  const toggle = (text: string) => setChosen((c) => (c.includes(text) ? c.filter((t) => t !== text) : [...c, text]));
  const onto = suggestion.existing && suggestion.existing.department === department ? suggestion.existing : null;

  return (
    <form
      className="flex flex-col gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        // the count the server moved: requests may have been written or edited since this screen loaded
        change(
          () => adoptOtherProblem({ department, label, names: chosen, move }),
          (res) => {
            const moved = (res.data as { moved?: number } | undefined)?.moved ?? 0;
            return moved ? `« ${label.trim()} » est dans la liste ; ${plural(moved, "requête déplacée", "requêtes déplacées")}.` : `« ${label.trim()} » est dans la liste.`;
          },
          close
        );
      }}
    >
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
            <span className="shrink-0 tabular-nums text-fg-muted">{plural(n.count, "requête")}</span>
          </label>
        ))}
      </fieldset>

      <label className="flex min-h-11 cursor-pointer items-start gap-3 text-sm">
        <input type="checkbox" checked={move} onChange={(e) => setMove(e.target.checked)} className="focus-ring mt-0.5 size-5 shrink-0 rounded border-border-strong accent-brand" />
        <span>
          Déplacer les requêtes cochées sur ce problème
          <span className="block text-xs text-fg-muted">Elles comptent alors avec lui dans les analyses ; les mots écrits restent dans le journal d’activité.</span>
        </span>
      </label>

      <Button type="submit" variant="primary" size="lg" disabled={pending || (move && !chosen.length) || !department} leftIcon={<Plus className="size-4" aria-hidden />} className="w-full justify-center">
        {onto ? `Déplacer sur « ${onto.label} »` : "Ajouter à la liste"}
      </Button>
    </form>
  );
}
