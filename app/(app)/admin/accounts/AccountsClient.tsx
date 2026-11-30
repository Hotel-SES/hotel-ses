"use client";

import type { Account } from "@/lib/server/accounts";
import { AccountsView } from "@/components/features/admin/AccountsView";
import { useAccounts } from "@/hooks/useAccounts";
import { useActions } from "@/hooks/useActions";
import { useConfirm } from "@/hooks/useConfirm";

/** Accounts: add a person, change the username or access role, reset the password, disable / re-enable. */
export function AccountsClient({
  accounts,
  departments,
  currentUserId,
  isAdmin,
}: {
  accounts: Account[];
  departments: { value: string; label: string }[];
  currentUserId: string;
  isAdmin: boolean;
}) {
  const actions = useActions();
  const confirm = useConfirm(actions);
  const list = useAccounts(actions, accounts, departments, isAdmin, confirm.ask);
  return (
    <>
      <AccountsView
        accounts={list.accounts}
        currentUserId={currentUserId}
        canManageAdmins={isAdmin}
        pending={actions.isPending}
        onAdd={list.openCreate}
        onEdit={list.openEdit}
        onReset={list.reset}
        onToggleActive={list.toggleActive}
      />
      {list.elements}
      {confirm.element}
    </>
  );
}
