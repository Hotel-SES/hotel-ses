import { NotFound } from "@/components/ui/not-found";
import { pageTitle } from "@/lib/brand";
import { loadHotelIdentity } from "@/lib/server/hotel";

export default async function NotFoundPage() {
  return <NotFound documentTitle={pageTitle("Page introuvable", (await loadHotelIdentity()).name)} />;
}
