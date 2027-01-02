import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RoomDetailView } from "@/components/features/detail/RoomDetailView";
import { requireRoute } from "@/lib/server/session";
import { loadRoomDetail } from "@/utils/loadHotelData";

export async function generateMetadata({ params }: PageProps<"/rooms/[number]">): Promise<Metadata> {
  const { number } = await params;
  return { title: `Chambre ${number}` };
}

export default async function RoomPage({ params }: PageProps<"/rooms/[number]">) {
  await requireRoute("/rooms");
  const detail = await loadRoomDetail((await params).number);
  if (!detail) notFound();
  return <RoomDetailView room={detail.room} tickets={detail.tickets} movedFrom={detail.movedFrom} frame="page" />;
}
