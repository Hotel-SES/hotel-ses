import type { Metadata } from "next";
import { ReviewsView } from "@/components/features/marketing/ReviewsView";
import { requireRoute } from "@/lib/server/session";
import { loadReviewRequests } from "@/utils/loadHotelData";

export const metadata: Metadata = { title: "Avis clients" };

/** The réclamations noted from guest reviews, and where each stands. */
export default async function ReviewsPage() {
  await requireRoute("/marketing/reviews");
  return <ReviewsView tickets={await loadReviewRequests()} />;
}
