import type { Metadata } from "next";
import { requireRoute } from "@/lib/server/session";
import { loadAccounts } from "@/lib/server/accounts";
import { AccountsClient } from "./AccountsClient";

export const metadata: Metadata = { title: "Comptes · Hotel SES" };

export default async function AccountsPage() {
  const session = await requireRoute("/admin/accounts");
  const accounts = await loadAccounts();
  return <AccountsClient accounts={accounts} currentUserId={session.userId} isAdmin={session.role === "admin"} />;
}
