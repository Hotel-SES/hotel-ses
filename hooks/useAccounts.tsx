"use client";

import { useCallback, useState } from "react";
import type { Account } from "@/lib/server/accounts";
import { AccountFormSheet, type AccountFormInput } from "@/components/features/admin/AccountFormSheet";
import { TemporaryPasswordSheet, type HandOver } from "@/components/features/admin/TemporaryPasswordSheet";
import { resetAccountPassword, setAccountActive, updateAccount } from "@/app/admin-actions";
import { useSyncedState } from "./useActions";
import type { ConfirmRequest, PortalRunner } from "./useConfirm";

/**
 * Account management: list, username and access, password reset, disable / enable.
 * A person is added and leaves in Personnel (HR): their account comes and goes with
 * their record. A new temporary password is shown once
 * in its own modal. Render `elements` once.
 */
export function useAccounts(
  p: PortalRunner,
  accountList: Account[],
  canMakeAdmin: boolean,
  ask: (r: ConfirmRequest) => void
) {
  const { run, runForResult, refused, flash, isPending } = p;
  const [accounts, setAccounts] = useSyncedState<Account[]>(accountList);
  const [form, setForm] = useState<{ open: boolean; account: Account | null }>({ open: false, account: null });
  const [credentials, setCredentials] = useState<HandOver | null>(null);
  const openEdit = useCallback((account: Account) => setForm({ open: true, account }), []);
  const setFormOpen = useCallback((open: boolean) => setForm((f) => ({ ...f, open })), []);
  const patch = useCallback((id: string, change: Partial<Account>) => setAccounts((prev) => prev.map((a) => (a.id === id ? { ...a, ...change } : a))), [setAccounts]);

  const save = (input: AccountFormInput) =>
    runForResult(async () => {
      const account = form.account;
      if (!account) return false;
      // what the list showed: refused if someone changed the access or username since
      const res = await updateAccount(account.id, { role: input.role, username: input.username }, { app_role: account.role, username: account.username });
      if (res.success) {
        const username = res.data.username;
        patch(account.id, { role: input.role, username });
        setFormOpen(false);
        flash(
          "success",
          username === account.username
            ? `Le compte ${username} a été mis à jour.`
            : `L’identifiant ${account.username} devient ${username} : prévenez ${account.display_name}, qui se connectera désormais avec le nouveau.`
        );
      } else {
        // a stale form is closed: the list reloads with the current account
        if ("stale" in res) setFormOpen(false);
        refused(res, res.error || `Impossible de mettre à jour le compte ${account.username}.`);
      }
      return Boolean(res.success);
    });

  const reset = useCallback(
    (a: Account) =>
      ask({
        title: "Réinitialiser le mot de passe",
        description: `Générer un nouveau mot de passe temporaire pour ${a.display_name} (${a.username}) ? L’actuel ne fonctionnera plus et ses appareils sont déconnectés.`,
        confirmLabel: "Réinitialiser",
        tone: "primary",
        action: async () => {
          const res = await resetAccountPassword(a.id);
          if (res.success) {
            patch(a.id, { must_change_password: true, password_expires_at: res.data.expiresAt });
            setCredentials({ fullName: a.display_name, username: a.username, password: res.data.temporaryPassword, expiresAt: res.data.expiresAt });
          } else flash("danger", res.error || "Impossible de réinitialiser le mot de passe.");
        },
      }),
    [ask, patch, flash]
  );

  // Re-enabling is harmless and immediate; disabling blocks someone, so it confirms.
  const toggleActive = useCallback(
    (a: Account) => {
      const apply = async () => {
        const res = await setAccountActive(a.id, !a.is_active);
        if (res.success) {
          patch(a.id, { is_active: !a.is_active });
          flash("success", a.is_active ? `Le compte ${a.username} est désactivé.` : `Le compte ${a.username} est réactivé.`);
        } else flash("danger", res.error || "Impossible de changer le statut du compte.");
      };
      if (!a.is_active) return run(apply);
      ask({
        title: "Désactiver le compte",
        description: `${a.display_name} (${a.username}) est déconnecté(e) tout de suite, partout, et ne pourra plus se connecter tant que le compte n’est pas réactivé. Ses demandes ouvertes reviennent à son service.`,
        confirmLabel: "Désactiver",
        tone: "danger",
        action: apply,
      });
    },
    [ask, run, patch, flash]
  );

  const elements = (
    <>
      <AccountFormSheet key={`account-${form.account?.id ?? "none"}`} open={form.open} onOpenChange={setFormOpen} account={form.account} canMakeAdmin={canMakeAdmin} pending={isPending} onSubmit={save} />
      <TemporaryPasswordSheet credentials={credentials} onClose={() => setCredentials(null)} />
    </>
  );

  return { accounts, openEdit, reset, toggleActive, elements };
}
