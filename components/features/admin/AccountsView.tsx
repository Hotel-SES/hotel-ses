"use client";

import { memo, useMemo } from "react";
import { useUrlFilters } from "@/hooks/useUrlFilters";
import { KeyRound, Pencil, Power, UsersRound } from "lucide-react";
import type { Account } from "@/lib/server/accounts";
import { Avatar } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { DataTable, DataTableActions, ROW_BUTTON, ROW_ICON_BUTTON, type DataTableColumn, rowFixedWidth } from "@/components/ui/data-table";
import { FilterBar, SearchInput, SelectField } from "@/components/features/Filters";
import { EmptyState, Panel } from "@/components/features/Panel";
import { ToneBadge } from "@/components/features/StatusBadges";
import { formatDateTime } from "@/lib/datetime";
import { avatarSrc } from "@/lib/avatar";
import { temporaryPasswordExpired } from "@/lib/accounts";
import { plural } from "@/lib/format";
import { useServices } from "@/components/app/HotelLists";
import { ROLES, ROLE_LABEL, type Role } from "@/lib/roles";
import type { Tone } from "@/lib/rooms";

/** In the URL (/admin/accounts?q=…&role=…): kept on refresh, Back and shared links. */
const ACCOUNT_FILTERS = { q: "", role: "ALL" };

const ROLE_TONE: Record<Role, Tone> = { admin: "special", it: "special", gm: "info", marketing: "info", rh: "success", reception: "neutral", maintenance: "neutral", housekeeping: "neutral", staff: "neutral" };
const ROLE_FILTER = [{ value: "ALL", label: "Tous les accès" }, ...ROLES.map((r) => ({ value: r, label: ROLE_LABEL[r] }))];

function status(a: Account): { label: string; tone: Tone } {
  if (!a.is_active) return { label: "Désactivé", tone: "danger" };
  if (a.must_change_password && temporaryPasswordExpired(a.password_expires_at)) return { label: "Mot de passe expiré", tone: "danger" };
  if (a.must_change_password) return { label: "Mot de passe à définir", tone: "warning" };
  return { label: "Actif", tone: "success" };
}

/** Accounts: every employee's sign-in (username, access, status, last sign-in). People are added in Personnel. */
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
  const search = filters.q;
  const setSearch = (q: string) => setFilters({ q });
  const role = filters.role;
  const setRole = (value: string) => setFilters({ role: value });
  const rows = useMemo(() => {
    const q = search.trim().toLowerCase();
    return accounts.filter(
      (a) => (role === "ALL" || a.role === role) && (!q || a.username.includes(q) || a.display_name.toLowerCase().includes(q))
    );
  }, [accounts, search, role]);
  const serviceName = useServices().name;

  const columns = useMemo<DataTableColumn<Account>[]>(
    () => [
      {
        key: "display_name",
        header: "Compte",
        primary: true,
        minWidth: 12,
        grow: 1.6,
        cell: (a) => (
          <span className="flex min-w-0 items-center gap-2.5">
            <Avatar src={avatarSrc({ username: a.username, staffId: a.staff_id })} name={a.display_name} />
            <span className="min-w-0">
              <span className="block truncate font-medium text-fg">{a.display_name}</span>
              <span className="block truncate text-xs text-fg-muted">
                <span className="font-mono">{a.username}</span>
                {a.id === currentUserId && " · vous"}
              </span>
            </span>
          </span>
        ),
      },
      {
        key: "role",
        header: "Accès",
        minWidth: 13.5, // « Accès gouvernance · chef » badge + padding
        accessor: (a) => ROLE_LABEL[a.role],
        cell: (a) => (
          <ToneBadge tone={ROLE_TONE[a.role]} dot={false}>
            {ROLE_LABEL[a.role]}
            {a.is_supervisor && " · chef"}
          </ToneBadge>
        ),
      },
      {
        key: "department",
        header: "Service",
        minWidth: 9,
        priority: 3,
        accessor: (a) => serviceName(a.department),
        // one line: the phone list writes each value beside its label (the job is in Personnel)
        cell: (a) => <span className="truncate text-fg-secondary">{serviceName(a.department)}</span>,
      },
      {
        key: "status",
        header: "Statut",
        minWidth: 10.5,
        accessor: (a) => status(a).label,
        cell: (a) => {
          const s = status(a);
          return <ToneBadge tone={s.tone}>{s.label}</ToneBadge>;
        },
      },
      {
        key: "last_sign_in_at",
        header: "Dernière connexion",
        minWidth: 9,
        priority: 2,
        accessor: (a) => (a.last_sign_in_at ? new Date(a.last_sign_in_at).getTime() : 0),
        cell: (a) => <span className="whitespace-nowrap text-fg-secondary">{a.last_sign_in_at ? formatDateTime(a.last_sign_in_at) : "Jamais"}</span>,
      },
      {
        key: "actions",
        header: "Actions",
        sortable: false,
        align: "right",
        minWidth: 20, // « Réinitialiser » + « Désactiver » + edit (small buttons) + padding
        grow: 1.2,
        fullWidthOnMobile: true,
        mobileLabel: "",
        accessor: () => "",
        cell: (a) => {
          const self = a.id === currentUserId;
          const locked = a.role === "admin" && !canManageAdmins;
          if (locked) return <span className="block text-right text-xs text-fg-muted">Géré par un administrateur</span>;
          return (
            <DataTableActions>
              <Button variant="outline" size={ROW_BUTTON} title="Générer un nouveau mot de passe temporaire" onClick={() => onReset(a)} disabled={pending} leftIcon={<KeyRound className="size-3.5" aria-hidden />}>
                Réinitialiser
              </Button>
              <Button
                variant="secondary"
                size={ROW_BUTTON}
                {...rowFixedWidth("7.5rem")}
                title={a.is_active ? "Désactiver le compte" : "Réactiver le compte"}
                onClick={() => onToggleActive(a)}
                disabled={pending || (self && a.is_active)}
                leftIcon={<Power className="size-3.5" aria-hidden />}
              >
                {a.is_active ? "Désactiver" : "Réactiver"}
              </Button>
              <Button variant="ghost" size={ROW_ICON_BUTTON} className="flex-none" title={`Modifier ${a.username}`} aria-label={`Modifier ${a.username}`} onClick={() => onEdit(a)} disabled={pending}>
                <Pencil className="size-3.5" aria-hidden />
              </Button>
            </DataTableActions>
          );
        },
      },
    ],
    [currentUserId, canManageAdmins, pending, onEdit, onReset, onToggleActive, serviceName]
  );

  return (
    <Panel
      title="Comptes"
      description={`${rows.length} sur ${plural(accounts.length, "compte")}. Une personne s’ajoute dans Personnel, avec son compte ; ici se règlent son identifiant et son accès.`}
      icon={<UsersRound />}
    >
      <FilterBar className="mb-4">
        <SearchInput label="Rechercher un compte" placeholder="Nom ou identifiant" value={search} onChange={setSearch} />
        <SelectField label="Accès" value={role} onChange={setRole} options={ROLE_FILTER} />
      </FilterBar>
      <DataTable<Account>
        rows={rows}
        columns={columns}
        getRowLabel={(a) => `${a.display_name} (${a.username})`}
        selectable={false}
        searchable={false}
        maxHeight={null}
        defaultSort={{ key: "display_name", dir: "asc" }}
        pageSize={50}
        density="compact"
        emptyState={<EmptyState icon={<UsersRound />} title="Aucun compte" description="Chaque membre du personnel a son compte : ajoutez une personne ici ou dans Personnel." />}
        ariaLabel="Comptes"
      />
    </Panel>
  );
});
