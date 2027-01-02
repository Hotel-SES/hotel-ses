import type { Metadata } from "next";
import { LOST_ITEMS_PATH } from "@/lib/lost-items";
import { can } from "@/lib/permissions";
import { loadLostItems } from "@/lib/server/floor-reports";
import { requireRoute } from "@/lib/server/session";
import { LostItemsClient } from "./LostItemsClient";

export const metadata: Metadata = { title: "Objets trouvés" };

export default async function LostItemsPage() {
  const session = await requireRoute(LOST_ITEMS_PATH);
  return <LostItemsClient {...await loadLostItems()} mayAdd={can(session.rights, "floor_reports.write")} mayReturn={can(session.rights, "lost_items.return")} />;
}
