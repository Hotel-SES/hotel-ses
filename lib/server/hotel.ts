import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { createClient } from "@/utils/supabase/server";
import { HOTEL_COLUMNS, HOTEL_IDENTITY_COLUMNS, NO_HOTEL, type Hotel, type HotelIdentity } from "@/lib/hotel";

/**
 * The signed-in person's hotel (identity and settings), cached per request. A failed
 * read throws; the app's shell catches it (lib/server/lists.ts orEmpty does the same for lists).
 */
export const loadHotel = cache(async (): Promise<Hotel> => {
  const { data, error } = await createClient(await cookies()).from("hotels").select(HOTEL_COLUMNS).limit(1).single();
  if (error) throw new Error(`Could not load the hotel: ${error.message}`);
  return data as Hotel;
});

/**
 * The hotel's identity for a page anyone may open (sign-in, privacy, terms), signed in
 * or not: the database lets a signed-out visitor read these columns only. These pages
 * still render if it fails (the product's name, no logo); the failure is logged.
 */
export const loadHotelIdentity = cache(async (): Promise<HotelIdentity> => {
  const { data, error } = await createClient(await cookies()).from("hotels").select(HOTEL_IDENTITY_COLUMNS).order("id").limit(1).maybeSingle();
  if (error || !data) {
    console.error("Could not load the hotel's identity:", error?.message ?? "no hotel");
    return NO_HOTEL;
  }
  return data as HotelIdentity;
});
