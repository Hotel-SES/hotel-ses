import type { Metadata } from "next";
import { toHotelDateTimeValue } from "@/lib/datetime";
import { loadArrivals } from "@/lib/server/arrivals";
import { requireRoute } from "@/lib/server/session";
import { loadHotelData } from "@/utils/loadHotelData";
import { ArrivalsClient } from "./ArrivalsClient";

export const metadata: Metadata = { title: "Arrivées" };

export default async function ArrivalsPage() {
  await requireRoute("/arrivals");
  const [arrivals, { rooms }] = await Promise.all([loadArrivals(), loadHotelData({ rooms: true })]);
  return <ArrivalsClient {...arrivals} rooms={rooms} today={toHotelDateTimeValue(new Date()).slice(0, 10)} />;
}
