import type { Metadata } from "next";
import { requireRoute } from "@/lib/server/session";
import { loadAccounts } from "@/lib/server/accounts";
import { departmentLabel } from "@/lib/format";
import { loadHotelData } from "@/utils/loadHotelData";
import { AccountsClient } from "./AccountsClient";

export const metadata: Metadata = { title: "Comptes · Hotel SES" };

export default async function AccountsPage() {
  const session = await requireRoute("/admin/accounts");
  const [accounts, { staffList, departmentsList }] = await Promise.all([loadAccounts(), loadHotelData({ staff: true, departments: true })]);
  const departments = departmentsList.map((d) => ({ value: d.code, label: departmentLabel(d.code) }));
  return <AccountsClient accounts={accounts} staff={staffList} departments={departments} currentUserId={session.userId} isAdmin={session.role === "admin"} />;
}
