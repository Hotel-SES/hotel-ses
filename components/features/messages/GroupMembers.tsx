"use client";

import { useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, UserMinus, UserPlus } from "lucide-react";
import { ResponsiveSheet, SheetActions } from "@/components/app/ResponsiveSheet";
import { Button } from "@/components/ui/button";
import { Field, SearchField, TextInput } from "@/components/features/Forms";
import { useJobs, useServices } from "@/components/app/HotelLists";
import { useActions } from "@/hooks/useActions";
import { canManageGroup, canPickForGroup, conversationKindLabel, personMatches, type ChatPerson, type ConversationSummary, type GroupRights } from "@/lib/messages";
import { addGroupMembers, removeGroupMember, renameGroup } from "@/app/message-actions";
import { PersonCheckRow, PersonLine } from "./parts";
import { cn } from "@/lib/utils";
import { useOnline } from "@/components/app/LiveBadges";
import { ServiceChips } from "./ServiceChips";

/**
 * A group's members, for everyone in it; whoever manages the group (lib/messages.ts
 * canManageGroup) adds people and takes them out here. A chef de service sees only
 * the people of their service to add, and removes only them. They also rename it
 * (`renaming`: the sheet opens on that, from the ⋮ menu). An automatic group keeps its
 * name and its people (`stays`): only guests are added and removed.
 */
export function GroupMembers({
  open,
  onClose,
  conversation,
  members,
  meId,
  people,
  rights,
  renaming: startRenaming = false,
}: {
  open: boolean;
  renaming?: boolean;
  onClose: () => void;
  conversation: ConversationSummary;
  members: (ChatPerson & { stays: boolean })[];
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
  const [renaming, setRenaming] = useState(false);
  const [name, setName] = useState(conversation.name ?? "");
  const [openedAt, setOpenedAt] = useState(open);
  // each opening starts from the group's current name, on the view it was opened for
  if (open !== openedAt) {
    setOpenedAt(open);
    if (open) {
      setRenaming(startRenaming);
      setName(conversation.name ?? "");
    }
  }
  const manage = canManageGroup(rights, conversation.department);
  const online = useOnline();

  const sorted = useMemo(() => [...members].sort((a, b) => (a.id === meId ? -1 : b.id === meId ? 1 : a.full_name.localeCompare(b.full_name, "fr"))), [members, meId]);
  // who may still be added; the chips pick from all of them, whatever the search
  const addable = useMemo(() => {
    const inGroup = new Set(members.map((m) => m.id));
    return people.filter((p) => !inGroup.has(p.id) && canPickForGroup(rights, conversation.department, p, conversation.automatic));
  }, [people, members, rights, conversation.department, conversation.automatic]);
  const candidates = useMemo(
    () => addable.filter((p) => personMatches(p, search, services.name, jobs.label)).sort((a, b) => a.full_name.localeCompare(b.full_name, "fr")),
    [addable, search, services, jobs]
  );

  const close = () => {
    setAdding(false);
    setChosen([]);
    setSearch("");
    setRenaming(false);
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
  const newName = name.trim();
  const canRename = !isPending && newName.length > 0 && newName !== conversation.name;
  const rename = () =>
    run(async () => {
      const res = await renameGroup(conversation.id, newName);
      done(res, "Groupe renommé.", () => (startRenaming ? close() : setRenaming(false)));
    });
  const toggle = (id: number) => setChosen((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));

  return (
    <ResponsiveSheet
      open={open}
      onOpenChange={(next) => !next && close()}
      title={renaming ? "Renommer le groupe" : adding ? "Ajouter des personnes" : "Membres du groupe"}
      description={renaming ? "Tous les membres voient le nouveau nom. Le changement est inscrit au Journal d’activité." : adding ? (conversation.department && !rights.all && !conversation.automatic ? `Les personnes du service ${services.name(conversation.department)}.` : "Choisissez les personnes à ajouter.") : conversationKindLabel({ ...conversation, member_count: members.length }, services.name)}
      footer={
        renaming ? (
          <SheetActions onCancel={() => (startRenaming ? close() : setRenaming(false))} cancelDisabled={isPending}>
            <Button variant="primary" onClick={rename} disabled={!canRename} isLoading={isPending} loadingText="Enregistrement…" className="justify-center">
              Renommer
            </Button>
          </SheetActions>
        ) : adding ? (
          <SheetActions onCancel={() => (setAdding(false), setChosen([]))} cancelDisabled={isPending}>
            <Button variant="primary" onClick={add} disabled={isPending || chosen.length === 0} isLoading={isPending} loadingText="Ajout…" className="justify-center">
              {chosen.length ? `Ajouter (${chosen.length})` : "Ajouter"}
            </Button>
          </SheetActions>
        ) : undefined
      }
    >
      {renaming ? (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (canRename) rename();
          }}
        >
          <Field label="Nom du groupe" htmlFor="group-name">
            <TextInput id="group-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoFocus autoComplete="off" />
          </Field>
        </form>
      ) : adding ? (
        <div className="flex flex-col gap-2">
          <SearchField label="Rechercher une personne" value={search} onChange={setSearch} placeholder="Rechercher un nom, une fonction ou un service" inputClassName="h-10" />
          <ServiceChips people={addable} chosen={chosen} onChange={setChosen} className="pt-1" />
          {candidates.length === 0 ? (
            <p className="py-6 text-center text-sm text-fg-muted">{search ? "Personne ne correspond à cette recherche." : "Tout le monde fait déjà partie du groupe."}</p>
          ) : (
            <ul className="-mx-2">
              {candidates.map((p) => (
                <li key={p.id}>
                  <PersonCheckRow person={p} checked={chosen.includes(p.id)} onToggle={() => toggle(p.id)} compact />
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-1">
          {manage && (addable.length > 0 || !conversation.automatic) && (
            <div className={cn("mb-2 grid gap-2", !conversation.automatic && "grid-cols-2")}>
              <Button variant="secondary" leftIcon={<UserPlus className="size-4" aria-hidden />} onClick={() => setAdding(true)} className="justify-center">
                {conversation.automatic ? "Ajouter un invité" : "Ajouter"}
              </Button>
              {!conversation.automatic && (
                <Button variant="secondary" leftIcon={<Pencil className="size-4" aria-hidden />} onClick={() => (setName(conversation.name ?? ""), setRenaming(true))} className="justify-center">
                  Renommer
                </Button>
              )}
            </div>
          )}
          <ul className="-mx-2">
            {sorted.map((p) => (
              <li key={p.id} className="flex h-16 items-center gap-3 rounded-xl px-2">
                <PersonLine person={p} compact suffix={p.id === meId ? "Vous" : conversation.automatic && !p.stays ? "Invité" : undefined} online={p.id !== meId && online.has(p.id)} />
                {manage && p.id !== meId && !p.stays && canPickForGroup(rights, conversation.department, p, conversation.automatic) && (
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
