"use client";

import { memo, useMemo, useState, type ReactNode } from "react";
import { KeyRound, Pencil, Power, UsersRound } from "lucide-react";
import type { Account } from "@/lib/server/accounts";
import { ResponsiveSheet } from "@/components/app/ResponsiveSheet";
import { useServices } from "@/components/app/HotelLists";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { TabBar } from "@/components/ui/tab-bar";
import { SearchAndFilters, SearchInput, SelectField } from "@/components/features/Filters";
import { Card, CardGrid, PersonRow, SummaryLine } from "@/components/features/PageParts";
import { EmptyState } from "@/components/features/Panel";
import { ToneBadge } from "@/components/features/StatusBadges";
import { useUrlFilters } from "@/hooks/useUrlFilters";
import { temporaryPasswordExpired } from "@/lib/accounts";
import { avatarSrc } from "@/lib/avatar";
import { formatDateTime } from "@/lib/datetime";
import { plural } from "@/lib/format";
import { ROLES, ROLE_LABEL } from "@/lib/roles";
import type { Tone } from "@/lib/rooms";

/** In the URL (/admin/accounts?tab=…&q=…&role=…): kept on refresh, Back and shared links. */
const ACCOUNT_FILTERS = { tab: "", q: "", role: "ALL" };

const ROLE_FILTER = [{ value: "ALL", label: "Tous les accès" }, ...ROLES.map((r) => ({ value: r, label: ROLE_LABEL[r] }))];

type AccountTab = "EXPIRED" | "ACTIVE" | "ALL";

const expired = (a: Account) => a.is_active && a.must_change_password && temporaryPasswordExpired(a.password_expires_at);

function status(a: Account): { label: string; tone: Tone } {
  if (a.awaits_approval) return { label: "En attente des RH", tone: "warning" };
  if (!a.is_active) return { label: "Désactivé", tone: "danger" };
  if (expired(a)) return { label: "Mot de passe expiré", tone: "danger" };
  if (a.must_change_password) return { label: "Mot de passe à définir", tone: "warning" };
  return { label: "Actif", tone: "success" };
}

const access = (a: Account) => `${ROLE_LABEL[a.role]}${a.is_supervisor ? " · chef" : ""}`;

/** Accounts: the ones whose temporary password expired first, then everyone. A tap opens the rest. People are added in Personnel. */
export const AccountsView = memo(function AccountsView({
  accounts,
  currentUserId,
  canManageAdmins,
  pending,
  onEdit,
  onReset,
  onToggleActive,
}: {
  accounts: readonly Account[];
  currentUserId: string;
  /** False for the IT manager: an administrator's account is shown, not managed. */
  canManageAdmins: boolean;
  pending: boolean;
  onEdit: (a: Account) => void;
  onReset: (a: Account) => void;
  onToggleActive: (a: Account) => void;
}) {
  const [filters, setFilters] = useUrlFilters(ACCOUNT_FILTERS);
  const [openId, setOpenId] = useState<string | null>(null);
  const expiredCount = useMemo(() => accounts.filter(expired).length, [accounts]);
  const activeCount = useMemo(() => accounts.filter((a) => a.is_active && !expired(a)).length, [accounts]);
  const q = filters.q.trim().toLowerCase();
  const tab: AccountTab = filters.tab === "EXPIRED" || filters.tab === "ACTIVE" || filters.tab === "ALL" ? filters.tab : expiredCount ? "EXPIRED" : "ALL";
  const rows = useMemo(
    () =>
      accounts
        // a search looks at every account, whatever the tab
        .filter((a) => (q ? a.username.includes(q) || a.display_name.toLowerCase().includes(q) : tab === "ALL" || (tab === "EXPIRED" ? expired(a) : a.is_active && !expired(a))))
        .filter((a) => filters.role === "ALL" || a.role === filters.role)
        .sort((a, b) => a.display_name.localeCompare(b.display_name, "fr")),
    [accounts, q, tab, filters.role]
  );
  const locked = (a: Account) => a.role === "admin" && !canManageAdmins;
  const opened = accounts.find((a) => a.id === openId);

  return (
    <>
      <div className="flex flex-col gap-3">
        <SummaryLine>{plural(accounts.length, "compte")}</SummaryLine>
        <TabBar<AccountTab>
          label="Comptes"
          value={q ? undefined : tab}
          onChange={(id) => setFilters({ tab: id, q: "" })}
          tabs={[
            { id: "EXPIRED", label: "Mot de passe expiré", badge: expiredCount },
            { id: "ACTIVE", label: "Actifs", count: activeCount },
            { id: "ALL", label: "Tous", count: accounts.length },
          ]}
        />
        <SearchAndFilters active={filters.role === "ALL" ? 0 : 1} search={<SearchInput label="Rechercher un compte" placeholder="Nom ou identifiant" value={filters.q} onChange={(value) => setFilters({ q: value })} />}>
          <SelectField label="Accès" value={filters.role} onChange={(role) => setFilters({ role })} options={ROLE_FILTER} />
        </SearchAndFilters>
      </div>

      {rows.length === 0 ? (
        <EmptyState icon={<UsersRound />} title="Aucun compte à afficher" />
      ) : (
        <CardGrid>
          {rows.map((a) => {
            const s = status(a);
            const badge = s.label !== "Actif" && (q || tab !== "EXPIRED");
            return (
              <Card
                key={a.id}
                className="py-3.5"
                onClick={() => setOpenId(a.id)}
                footer={
                  expired(a) &&
                  !locked(a) && (
                    <Button variant="outline" size="touch" className="w-full justify-center" disabled={pending} onClick={() => onReset(a)} leftIcon={<KeyRound className="size-4" aria-hidden />}>
                      Réinitialiser
                    </Button>
                  )
                }
              >
                <PersonRow avatar={<Avatar src={avatarSrc({ username: a.username, staffId: a.staff_id })} name={a.display_name} size="md" />} name={a.display_name} detail={access(a)} />
                {badge && (
                  <span className="mt-2">
                    <ToneBadge tone={s.tone}>{s.label}</ToneBadge>
                  </span>
                )}
              </Card>
            );
          })}
        </CardGrid>
      )}

      <ResponsiveSheet open={opened !== undefined} onOpenChange={(open) => !open && setOpenId(null)} title={opened?.display_name ?? ""} description={opened && access(opened)}>
        {opened && (
          <AccountSheet account={opened} self={opened.id === currentUserId} locked={locked(opened)} pending={pending} close={() => setOpenId(null)} {...{ onEdit, onReset, onToggleActive }} />
        )}
      </ResponsiveSheet>
    </>
  );
});

function AccountSheet({
  account: a,
  self,
  locked,
  pending,
  close,
  onEdit,
  onReset,
  onToggleActive,
}: {
  account: Account;
  self: boolean;
  locked: boolean;
  pending: boolean;
  close: () => void;
  onEdit: (a: Account) => void;
  onReset: (a: Account) => void;
  onToggleActive: (a: Account) => void;
}) {
  const s = status(a);
  const serviceName = useServices().name;
  const facts: [string, ReactNode][] = [
    ["Identifiant", <span key="u" className="font-mono">{a.username}</span>],
    ["Service", serviceName(a.department)],
    ["Dernière connexion", a.last_sign_in_at ? formatDateTime(a.last_sign_in_at) : "Jamais"],
  ];
  const button = (label: string, icon: ReactNode, action: (a: Account) => void, disabled = false) => (
    <Button
      variant="outline"
      size="lg"
      className="w-full justify-center"
      disabled={pending || disabled}
      leftIcon={icon}
      onClick={() => {
        close();
        action(a);
      }}
    >
      {label}
    </Button>
  );
  return (
    <div className="flex flex-col gap-4">
      <p className="flex items-center gap-2 text-sm">
        <ToneBadge tone={s.tone}>{s.label}</ToneBadge>
        {self && <span className="text-fg-muted">Votre compte</span>}
      </p>
      <dl className="flex flex-col gap-1.5 text-sm">
        {facts.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4">
            <dt className="text-fg-muted">{label}</dt>
            <dd className="min-w-0 truncate text-right">{value}</dd>
          </div>
        ))}
      </dl>
      {locked ? (
        <p className="text-sm text-fg-muted">Géré par un administrateur.</p>
      ) : (
        <div className="flex flex-col gap-2">
          {button("Réinitialiser le mot de passe", <KeyRound className="size-4" aria-hidden />, onReset)}
          {button("Modifier l’identifiant ou l’accès", <Pencil className="size-4" aria-hidden />, onEdit)}
          {!(self && a.is_active) && !a.awaits_approval && button(a.is_active ? "Désactiver le compte" : "Réactiver le compte", <Power className="size-4" aria-hidden />, onToggleActive)}
        </div>
      )}
    </div>
  );
}
