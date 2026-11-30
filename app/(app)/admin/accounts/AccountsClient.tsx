"use client";

import type { Staff } from "@/utils/roomsData";
import type { Account } from "@/lib/server/accounts";
import { AccountsView } from "@/components/features/admin/AccountsView";
import { useAccounts } from "@/hooks/useAccounts";
import { useActions } from "@/hooks/useActions";
import { useConfirm } from "@/hooks/useConfirm";

/** Accounts: give an employee a sign-in, change the access role, reset the password, disable / re-enable, delete. */
export function AccountsClient({
  accounts,
  staff,
  departments,
  currentUserId,
  isAdmin,
}: {
  accounts: Account[];
  staff: Staff[];
  departments: { value: string; label: string }[];
  currentUserId: string;
  isAdmin: boolean;
}) {
  const actions = useActions();
  const confirm = useConfirm(actions);
  const list = useAccounts(actions, accounts, staff, departments, isAdmin, confirm.ask);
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
        onRemove={list.remove}
      />
      {list.elements}
      {confirm.element}
    </>
  );
}
