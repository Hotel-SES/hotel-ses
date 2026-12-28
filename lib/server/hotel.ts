import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { HOTEL_COLUMNS, HOTEL_IDENTITY_COLUMNS, NO_HOTEL, type Hotel, type HotelIdentity } from "@/lib/hotel";

export const loadHotel = cache(async (): Promise<Hotel> => {
  const { data, error } = await createClient(await cookies()).from("hotels").select(HOTEL_COLUMNS).limit(1).single();
  if (error) throw new Error(`Could not load the hotel: ${error.message}`);
  return data as Hotel;
});

export const loadHotelIdentity = cache(async (): Promise<HotelIdentity> => {
  const { data, error } = await createClient(await cookies()).from("hotels").select(HOTEL_IDENTITY_COLUMNS).order("id").limit(1).maybeSingle();
  if (error || !data) {
    console.error("Could not load the hotel's identity:", error?.message ?? "no hotel");
    return NO_HOTEL;
  }
  return data as HotelIdentity;
});
