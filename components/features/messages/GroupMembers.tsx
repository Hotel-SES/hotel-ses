"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Check, Search, UserMinus, UserPlus } from "lucide-react";
import { ResponsiveSheet, SheetActions } from "@/components/app/ResponsiveSheet";
import { Button } from "@/components/ui/button";
import { TextInput } from "@/components/features/Forms";
import { useJobs, useServices } from "@/components/app/HotelLists";
import { useActions } from "@/hooks/useActions";
import { canManageGroup, canPickForGroup, conversationKindLabel, type ChatPerson, type ConversationSummary, type GroupRights } from "@/lib/messages";
import { cn } from "@/lib/utils";
import { addGroupMembers, removeGroupMember } from "@/app/message-actions";
import { PersonLine } from "./NewChatPanel";
import { ServiceChips } from "./ServiceChips";

/**
 * A group's members, for everyone in it; whoever manages the group (lib/messages.ts
 * canManageGroup) adds people and takes them out here. A chef de service sees only
 * the people of their service to add, and removes only them.
 */
export function GroupMembers({
  open,
  onClose,
  conversation,
  members,
  meId,
  people,
  rights,
}: {
  open: boolean;
  onClose: () => void;
  conversation: ConversationSummary;
  members: ChatPerson[];
  meId: number;
  people: ChatPerson[];
  rights: GroupRights;
}) {
  const router = useRouter();
  const services = useServices();
  const jobs = useJobs();
  const { run, flash, isPending } = useActions();
  const [adding, setAdding] = useState(false);
  const [chosen, setChosen] = useState<number[]>([]);
  const [search, setSearch] = useState("");
  const manage = canManageGroup(rights, conversation.department);

  const sorted = useMemo(() => [...members].sort((a, b) => (a.id === meId ? -1 : b.id === meId ? 1 : a.full_name.localeCompare(b.full_name, "fr"))), [members, meId]);
  // who may still be added; the chips pick from all of them, whatever the search
  const addable = useMemo(() => {
    const inGroup = new Set(members.map((m) => m.id));
    return people.filter((p) => !inGroup.has(p.id) && canPickForGroup(rights, conversation.department, p));
  }, [people, members, rights, conversation.department]);
  const candidates = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("fr");
    return addable
      .filter((p) => !q || p.full_name.toLocaleLowerCase("fr").includes(q) || services.name(p.department).toLocaleLowerCase("fr").includes(q) || jobs.label(p.role).toLocaleLowerCase("fr").includes(q))
      .sort((a, b) => a.full_name.localeCompare(b.full_name, "fr"));
  }, [addable, search, services, jobs]);

  const close = () => {
    setAdding(false);
    setChosen([]);
    setSearch("");
    onClose();
  };
  const done = (res: { success: boolean; error?: string }, message: string, after?: () => void) => {
    if (!res.success) return flash("danger", res.error || "Impossible d’enregistrer.");
    flash("success", message);
    after?.();
    router.refresh();
  };
  const add = () =>
    run(async () => {
      const res = await addGroupMembers(conversation.id, chosen);
      done(res, chosen.length > 1 ? `${chosen.length} personnes ajoutées.` : "Personne ajoutée.", () => {
        setAdding(false);
        setChosen([]);
        setSearch("");
      });
    });
  const remove = (person: ChatPerson) =>
    run(async () => {
      const res = await removeGroupMember(conversation.id, person.id);
      done(res, `${person.full_name} ne fait plus partie du groupe.`);
    });
  const toggle = (id: number) => setChosen((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={(next) => !next && close()}
      title={adding ? "Ajouter des personnes" : "Membres du groupe"}
      description={adding ? (conversation.department && !rights.all ? `Les personnes du service ${services.name(conversation.department)}.` : "Choisissez les personnes à ajouter.") : conversationKindLabel({ ...conversation, member_count: members.length }, services.name)}
      footer={
        adding ? (
          <SheetActions onCancel={() => (setAdding(false), setChosen([]))} cancelDisabled={isPending}>
            <Button variant="primary" onClick={add} disabled={isPending || chosen.length === 0} isLoading={isPending} loadingText="Ajout…" className="justify-center">
              {chosen.length ? `Ajouter (${chosen.length})` : "Ajouter"}
            </Button>
          </SheetActions>
        ) : undefined
      }
    >
      {adding ? (
        <div className="flex flex-col gap-2">
          <label className="relative block">
            <span className="sr-only">Rechercher une personne</span>
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-fg-muted" aria-hidden />
            <TextInput type="search" value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Rechercher un nom, une fonction ou un service" className="h-10 pl-9" />
          </label>
          <ServiceChips people={addable} chosen={chosen} onChange={setChosen} className="pt-1" />
          {candidates.length === 0 ? (
            <p className="py-6 text-center text-sm text-fg-muted">{search ? "Personne ne correspond à cette recherche." : "Tout le monde fait déjà partie du groupe."}</p>
          ) : (
            <ul className="-mx-2">
              {candidates.map((p) => {
                const on = chosen.includes(p.id);
                return (
                  <li key={p.id}>
                    <button type="button" role="checkbox" aria-checked={on} onClick={() => toggle(p.id)} className="focus-ring flex h-16 w-full items-center gap-3 rounded-xl px-2 text-left transition-colors hover:bg-surface-hover">
                      <PersonLine person={p} compact />
                      <span className={cn("grid size-5 shrink-0 place-items-center rounded-full border-2", on ? "border-brand bg-brand text-brand-foreground" : "border-border-strong")} aria-hidden>
                        {on && <Check className="size-3" strokeWidth={3} />}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-1">
          {manage && (
            <Button variant="secondary" leftIcon={<UserPlus className="size-4" aria-hidden />} onClick={() => setAdding(true)} className="mb-2 justify-center">
              Ajouter des personnes
            </Button>
          )}
          <ul className="-mx-2">
            {sorted.map((p) => (
              <li key={p.id} className="flex h-16 items-center gap-3 rounded-xl px-2">
                <PersonLine person={p} compact suffix={p.id === meId ? "Vous" : undefined} />
                {manage && p.id !== meId && canPickForGroup(rights, conversation.department, p) && (
                  <Button variant="ghost" size="icon-sm" onClick={() => remove(p)} disabled={isPending} aria-label={`Retirer ${p.full_name} du groupe`} title="Retirer du groupe" className="hover:bg-danger-subtle hover:text-danger">
                    <UserMinus className="size-4" aria-hidden />
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
    </ResponsiveSheet>
  );
}
