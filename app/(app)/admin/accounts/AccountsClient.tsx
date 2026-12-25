"use client";

import type { Account } from "@/lib/server/accounts";
import { AccountsView } from "@/components/features/admin/AccountsView";
import { PageStack } from "@/components/features/Panel";
import { useAccounts } from "@/hooks/useAccounts";
import { useActions } from "@/hooks/useActions";
import { useConfirm } from "@/hooks/useConfirm";

/** Accounts: change the username or access, reset the password, disable / re-enable. People are added in Personnel. */
export function AccountsClient({
  accounts,
  currentUserId,
  isAdmin,
}: {
  accounts: Account[];
  currentUserId: string;
  isAdmin: boolean;
}) {
  const actions = useActions();
  const confirm = useConfirm(actions);
  const list = useAccounts(actions, accounts, isAdmin, confirm.ask);
  return (
    <PageStack>
      <AccountsView
        accounts={list.accounts}
        currentUserId={currentUserId}
        canManageAdmins={isAdmin}
        pending={actions.isPending}
        onEdit={list.openEdit}
        onReset={list.reset}
        onToggleActive={list.toggleActive}
      />
      {list.elements}
      {confirm.element}
    </PageStack>
  );
}
