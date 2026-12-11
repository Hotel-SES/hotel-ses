import { NotFound } from "@/components/ui/not-found";
import { pageTitle } from "@/lib/brand";
import { loadHotelIdentity } from "@/lib/server/hotel";

/**
 * 404 for unknown URLs (and `notFound()` calls): easyui « Not Found », adapted
 * (components/ui/not-found.tsx). It renders inside the app shell and sets the tab
 * title itself; Next adds `noindex`.
 */
export default async function NotFoundPage() {
  return <NotFound documentTitle={pageTitle("Page introuvable", (await loadHotelIdentity()).name)} />;
}
