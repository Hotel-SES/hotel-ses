"use client";

import { useId, useMemo, useState } from "react";
import { Hash, MessageSquare, UsersRound } from "lucide-react";
import { ResponsiveSheet } from "@/components/app/ResponsiveSheet";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Field, Segmented, Select, TextInput } from "@/components/features/Forms";
import { roleLabel } from "@/components/features/hr/staff";
import { useActions } from "@/hooks/useActions";
import { avatarSrc } from "@/lib/avatar";
import { departmentLabel } from "@/lib/format";
import type { ChatPerson } from "@/lib/messages";
import { ROLES, ROLE_LABEL } from "@/lib/roles";
import { createChannel, createGroup, joinChannel, openDirectConversation } from "@/app/message-actions";

type Mode = "direct" | "group" | "channel";
type ChannelFor = "everyone" | "role" | "department";

const MODES: { value: Mode; label: string; icon: React.ReactNode }[] = [
  { value: "direct", label: "Personne", icon: <MessageSquare aria-hidden /> },
  { value: "group", label: "Groupe", icon: <UsersRound aria-hidden /> },
  { value: "channel", label: "Canal", icon: <Hash aria-hidden /> },
];

const CHANNEL_FOR: { value: ChannelFor; label: string }[] = [
  { value: "everyone", label: "Public" },
  { value: "role", label: "Un rôle" },
  { value: "department", label: "Un service" },
];

const ROLE_OPTIONS = ROLES.map((r) => ({ value: r as string, label: ROLE_LABEL[r] }));

/**
 * Start a conversation: write to one person, make a private group, or open a channel
 * (join a public one; management, the IT manager and the admin create them: public,
 * or kept for a role or a service, whose members are then added by themselves).
 */
export function NewConversationSheet({
  open,
  onOpenChange,
  meId,
  people,
  openChannels,
  departments,
  canCreateChannels,
  onOpened,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  meId: number;
  people: ChatPerson[];
  openChannels: { id: number; name: string }[];
  departments: { value: string; label: string }[];
  canCreateChannels: boolean;
  onOpened: (conversationId: number) => void;
}) {
  const id = useId();
  const { run, flash, isPending } = useActions();
  const [mode, setMode] = useState<Mode>("direct");
  const [search, setSearch] = useState("");
  const [name, setName] = useState("");
  const [chosen, setChosen] = useState<number[]>([]);
  const [channelFor, setChannelFor] = useState<ChannelFor>("everyone");
  const [role, setRole] = useState<string>(ROLE_OPTIONS[0].value);
  const [department, setDepartment] = useState(departments[0]?.value ?? "");

  const others = useMemo(() => {
    const q = search.trim().toLocaleLowerCase("fr");
    return people.filter((p) => p.id !== meId && (!q || p.full_name.toLocaleLowerCase("fr").includes(q) || departmentLabel(p.department).toLocaleLowerCase("fr").includes(q)));
  }, [people, meId, search]);

  const go = (action: () => Promise<{ success: boolean; error?: string; data?: { id: number } }>, fallback: string) =>
    run(async () => {
      const res = await action();
      if (res.success && res.data) {
        setName("");
        setChosen([]);
        setSearch("");
        onOpened(res.data.id);
      } else flash("danger", res.error || fallback);
    });

  const person = (p: ChatPerson, right?: React.ReactNode) => (
    <>
      <Avatar src={avatarSrc({ username: p.username, staffId: p.id })} name={p.full_name} size="md" />
      <span className="min-w-0 flex-1">
        <span className="block truncate text-sm font-medium text-fg">{p.full_name}</span>
        <span className="block truncate text-xs text-fg-muted">
          {roleLabel(p.role)} · {departmentLabel(p.department)}
        </span>
      </span>
      {right}
    </>
  );

  const searchField = (
    <Field label="Rechercher" htmlFor={`${id}-search`}>
      <TextInput id={`${id}-search`} type="search" autoComplete="off" placeholder="Nom ou service" value={search} onChange={(e) => setSearch(e.target.value)} />
    </Field>
  );

  return (
    <ResponsiveSheet open={open} onOpenChange={onOpenChange} title="Nouvelle conversation" description="Seuls les membres d’une conversation peuvent la lire.">
      <div className="flex flex-col gap-4">
        <Segmented label="Type de conversation" hideLabel value={mode} onChange={setMode} options={MODES} />

        {mode === "direct" && (
          <>
            {searchField}
            <ul className="flex max-h-80 flex-col gap-0.5 overflow-y-auto">
              {others.map((p) => (
                <li key={p.id}>
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => go(() => openDirectConversation(p.id), "Impossible d’ouvrir la conversation.")}
                    className="focus-ring flex min-h-14 w-full items-center gap-3 rounded-lg px-2 text-left transition-colors hover:bg-surface-hover disabled:opacity-60"
                  >
                    {person(p)}
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}

        {mode === "group" && (
          <>
            <Field label="Nom du groupe" htmlFor={`${id}-group`}>
              <TextInput id={`${id}-group`} autoComplete="off" maxLength={80} placeholder="ex. Séminaire du 12 décembre" value={name} onChange={(e) => setName(e.target.value)} />
            </Field>
            {searchField}
            <ul className="flex max-h-64 flex-col gap-0.5 overflow-y-auto">
              {others.map((p) => (
                <li key={p.id}>
                  <label className="flex min-h-14 cursor-pointer items-center gap-3 rounded-lg px-2 hover:bg-surface-hover">
                    {person(
                      p,
                      <input
                        type="checkbox"
                        checked={chosen.includes(p.id)}
                        onChange={() => setChosen((prev) => (prev.includes(p.id) ? prev.filter((x) => x !== p.id) : [...prev, p.id]))}
                        aria-label={`Ajouter ${p.full_name}`}
                        className="focus-ring size-5 shrink-0 rounded border-border-strong accent-brand"
                      />
                    )}
                  </label>
                </li>
              ))}
            </ul>
            <Button variant="primary" size="touch" className="justify-center" isLoading={isPending} disabled={!name.trim() || chosen.length === 0} onClick={() => go(() => createGroup(name, chosen), "Impossible de créer le groupe.")}>
              Créer le groupe ({chosen.length})
            </Button>
          </>
        )}

        {mode === "channel" && (
          <>
            <section>
              <h3 className="mb-2 text-sm font-semibold text-fg">Canaux publics à rejoindre</h3>
              {openChannels.length === 0 ? (
                <p className="text-sm text-fg-muted">Aucun canal public que vous n’ayez déjà rejoint.</p>
              ) : (
                <ul className="flex flex-col gap-0.5">
                  {openChannels.map((c) => (
                    <li key={c.id} className="flex min-h-12 items-center gap-3 rounded-lg px-2">
                      <Hash className="size-4 shrink-0 text-fg-muted" aria-hidden />
                      <span className="min-w-0 flex-1 truncate text-sm font-medium text-fg">{c.name}</span>
                      <Button variant="outline" size="sm" disabled={isPending} onClick={() => go(() => joinChannel(c.id), "Impossible de rejoindre le canal.")}>
                        Rejoindre
                      </Button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
            {canCreateChannels && (
              <section className="flex flex-col gap-4 border-t border-border pt-4">
                <h3 className="text-sm font-semibold text-fg">Créer un canal</h3>
                <Field label="Nom du canal" htmlFor={`${id}-channel`}>
                  <TextInput id={`${id}-channel`} autoComplete="off" maxLength={80} placeholder="ex. Annonces" value={name} onChange={(e) => setName(e.target.value)} />
                </Field>
                <Segmented label="Pour qui" value={channelFor} onChange={setChannelFor} options={CHANNEL_FOR} />
                {channelFor === "role" && (
                  <Field label="Rôle" htmlFor={`${id}-role`} hint="Toutes les personnes ayant ce rôle en font partie, automatiquement.">
                    <Select id={`${id}-role`} value={role} options={ROLE_OPTIONS} onChange={setRole} />
                  </Field>
                )}
                {channelFor === "department" && (
                  <Field label="Service" htmlFor={`${id}-dept`} hint="Toutes les personnes de ce service en font partie, automatiquement.">
                    <Select id={`${id}-dept`} value={department} options={departments} onChange={setDepartment} />
                  </Field>
                )}
                {channelFor === "everyone" && <p className="text-sm text-fg-muted">Tout le personnel peut le voir et le rejoindre.</p>}
                <Button
                  variant="primary"
                  size="touch"
                  className="justify-center"
                  isLoading={isPending}
                  disabled={!name.trim()}
                  onClick={() => go(() => createChannel(name, channelFor === "role" ? { role } : channelFor === "department" ? { department } : {}), "Impossible de créer le canal.")}
                >
                  Créer le canal
                </Button>
              </section>
            )}
          </>
        )}
      </div>
    </ResponsiveSheet>
  );
}
