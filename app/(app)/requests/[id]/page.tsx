import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RequestDetailView, RequestGone } from "@/components/features/detail/RequestDetailView";
import { requireRoute } from "@/lib/server/session";
import { loadRequestDetail } from "@/utils/loadHotelData";

export async function generateMetadata({ params }: PageProps<"/requests/[id]">): Promise<Metadata> {
  const { id } = await params;
  return { title: `N° ${id}` };
}

/** A request as a full page (refresh, shared link); from inside the app it opens as a modal instead. */
export default async function RequestPage({ params }: PageProps<"/requests/[id]">) {
  const session = await requireRoute("/requests");
  const detail = await loadRequestDetail(session.rights, (await params).id);
  if (!detail) notFound();
  if ("gone" in detail) return <RequestGone frame="page" />;
  return <RequestDetailView role={session.role} ticket={detail.ticket} staff={detail.staff} linked={detail.linked} frame="page" />;
}
