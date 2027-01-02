import type { Metadata } from "next";
import { can } from "@/lib/permissions";
import { GUEST_SERVICES_PATH } from "@/lib/guest-services";
import { loadGuestServices } from "@/lib/server/guest-services";
import { loadGuestServiceTypes } from "@/lib/server/lists";
import { requireRoute } from "@/lib/server/session";
import { loadHotelData } from "@/utils/loadHotelData";
import { GuestServicesClient } from "./GuestServicesClient";

export const metadata: Metadata = { title: "Services clients" };

export default async function GuestServicesPage() {
  const session = await requireRoute(GUEST_SERVICES_PATH);
  const mayCreate = can(session.rights, "services.create");
  const [services, types, hotel] = await Promise.all([loadGuestServices(), loadGuestServiceTypes(), mayCreate ? loadHotelData({ rooms: true }) : null]);
  return <GuestServicesClient {...services} types={types} rooms={hotel?.rooms ?? null} mayPrepare={can(session.rights, "services.prepare")} now={Date.now()} />;
}
