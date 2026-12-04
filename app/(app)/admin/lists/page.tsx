import type { Metadata } from "next";
import { requireRoute } from "@/lib/server/session";
import { loadProblems } from "@/lib/server/problems";
import { ListsClient } from "./ListsClient";

export const metadata: Metadata = { title: "Listes · Hotel SES" };

/** The hotel's own lists, managed by the IT manager and the admin: today the problems of a request. */
export default async function ListsPage() {
  await requireRoute("/admin/lists");
  return <ListsClient items={await loadProblems()} />;
}
