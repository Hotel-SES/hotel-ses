"use client";

import { useId, useState } from "react";
import { Archive, ArchiveRestore, ArrowDown, ArrowUp, Check, CircleHelp, ListChecks, Pencil, Plus, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { PageStack, Panel } from "@/components/features/Panel";
import { TextInput } from "@/components/features/Forms";
import { addProblem, moveProblem, renameProblem, setProblemArchived } from "@/app/list-actions";
import { useActions } from "@/hooks/useActions";
import { DISPATCH_DEPARTMENTS } from "@/lib/constants";
import { departmentIcon } from "@/lib/icons";
import { plural } from "@/lib/format";
import { OTHER_PROBLEM_LABEL, PROBLEM_LABEL_MAX, PROBLEM_LABEL_MIN, byPosition, type ProblemItem } from "@/lib/problems";

type Result = { success: boolean; error?: string };
/** Runs one change, says how it went, and on success runs `after`. */
type Change = (send: () => Promise<Result>, done: string, after?: () => void) => void;

/**
 * « Listes »: the problems reception picks from when it signals one, per service.
 * Add, rename, reorder, archive (an archived problem is no longer offered; old
 * requests keep it) and restore. « Autre » is always offered last and is not an item.
 * Each change is a server action; the page then shows the saved list.
 */
export function ListsClient({ items }: { items: ProblemItem[] }) {
  const actions = useActions();
  const change: Change = (send, done, after) =>
    actions.run(async () => {
      const res = await send();
      if (!res.success) return actions.flash("danger", res.error || "La modification n’a pas été enregistrée.");
      actions.flash("success", done);
      after?.();
    });

  return (
    <PageStack>
      <Panel
        title="Problèmes des demandes"
        description={`Ce que la réception choisit quand elle signale un problème, service par service, dans cet ordre. « ${OTHER_PROBLEM_LABEL} » est toujours proposé en dernier, avec un nom à préciser. Un problème archivé n’est plus proposé ; les anciennes demandes le gardent.`}
        icon={<ListChecks />}
      >
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-2">
          {DISPATCH_DEPARTMENTS.map((service) => (
            <ServiceList
              key={service.value}
              department={service.value}
              name={service.label}
              items={items.filter((i) => i.department === service.value)}
              pending={actions.isPending}
              change={change}
            />
          ))}
        </div>
      </Panel>
    </PageStack>
  );
}

function ServiceList({ department, name, items, pending, change }: { department: string; name: string; items: ProblemItem[]; pending: boolean; change: Change }) {
  const id = useId();
  const Icon = departmentIcon(department);
  const active = items.filter((i) => !i.archived_at).sort(byPosition);
  const archived = items.filter((i) => i.archived_at).sort((a, b) => a.label.localeCompare(b.label, "fr"));
  const [adding, setAdding] = useState("");
  const [editing, setEditing] = useState<{ id: number; label: string } | null>(null);

  return (
    <section className="flex flex-col rounded-xl border border-border bg-surface-raised" aria-labelledby={`${id}-title`}>
      <header className="flex items-center gap-2.5 border-b border-border px-4 py-3">
        <span className="grid size-8 shrink-0 place-items-center rounded-md bg-surface-hover text-fg-muted">
          <Icon className="size-4" aria-hidden />
        </span>
        <h3 id={`${id}-title`} className="min-w-0 flex-1 truncate font-semibold">
          {name}
        </h3>
        <span className="text-xs tabular-nums text-fg-muted">{plural(active.length, "problème")}</span>
      </header>

      <ol className="flex flex-col">
        {active.map((item, n) => (
          <li key={item.id} className="flex min-h-12 items-center gap-2 border-b border-border-subtle px-4 py-1.5">
            {editing?.id === item.id ? (
              <form
                className="flex min-w-0 flex-1 items-center gap-1.5"
                onSubmit={(e) => {
                  e.preventDefault();
                  change(() => renameProblem(item.id, editing.label), "Problème renommé.", () => setEditing(null));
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
                <span className="w-5 shrink-0 text-xs tabular-nums text-fg-muted">{n + 1}.</span>
                <span className="min-w-0 flex-1 text-sm">{item.label}</span>
                <span className="flex shrink-0 items-center">
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    disabled={pending || n === 0}
                    onClick={() => change(() => moveProblem(item.id, "up"), "Ordre modifié.")}
                    aria-label={`Monter « ${item.label} »`}
                    title="Monter"
                  >
                    <ArrowUp className="size-4" aria-hidden />
                  </Button>
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    disabled={pending || n === active.length - 1}
                    onClick={() => change(() => moveProblem(item.id, "down"), "Ordre modifié.")}
                    aria-label={`Descendre « ${item.label} »`}
                    title="Descendre"
                  >
                    <ArrowDown className="size-4" aria-hidden />
                  </Button>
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
                  <Button
                    size="icon-sm"
                    variant="ghost"
                    disabled={pending}
                    onClick={() => change(() => setProblemArchived(item.id, true), `« ${item.label} » archivé : il n’est plus proposé.`)}
                    aria-label={`Archiver « ${item.label} »`}
                    title="Archiver"
                  >
                    <Archive className="size-4" aria-hidden />
                  </Button>
                </span>
              </>
            )}
          </li>
        ))}
        <li className="flex min-h-12 items-center gap-2 border-b border-border-subtle px-4 py-1.5 text-fg-muted">
          <CircleHelp className="size-4 shrink-0" aria-hidden />
          <span className="min-w-0 flex-1 text-sm">{OTHER_PROBLEM_LABEL}</span>
          <span className="text-right text-xs">toujours proposé, nom à préciser</span>
        </li>
      </ol>

      <form
        className="flex items-center gap-2 px-4 py-3"
        onSubmit={(e) => {
          e.preventDefault();
          change(() => addProblem(department, adding), "Problème ajouté.", () => setAdding(""));
        }}
      >
        <TextInput
          aria-label={`Nouveau problème pour ${name}`}
          placeholder="Nouveau problème"
          required
          minLength={PROBLEM_LABEL_MIN}
          maxLength={PROBLEM_LABEL_MAX}
          value={adding}
          onChange={(e) => setAdding(e.target.value)}
          className="h-10"
        />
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
                  onClick={() => change(() => setProblemArchived(item.id, false), `« ${item.label} » est de nouveau proposé.`)}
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
