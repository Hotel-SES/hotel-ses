import type { Metadata } from "next";
import { headers } from "next/headers";
import { isCheckinCode, preferredLanguage } from "@/lib/checkin";
import { toHotelDateTimeValue } from "@/lib/datetime";
import { loadHotelIdentity } from "@/lib/server/hotel";
import { createAdminClient } from "@/utils/supabase/admin";
import { GuestFormPage } from "./GuestFormPage";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Check-in", robots: { index: false, follow: false }, referrer: "no-referrer" };

async function isOpen(code: string): Promise<boolean> {
  if (!isCheckinCode(code)) return false;
  const { data, error } = await createAdminClient().from("hotels").select("id").eq("checkin_code", code).maybeSingle();
  if (error) console.error("Failed to check the guest form's code:", error);
  return Boolean(data);
}

export default async function CheckinPage({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const [hotel, open, sent] = await Promise.all([loadHotelIdentity(), isOpen(code), headers()]);
  const accepted = (sent.get("accept-language") ?? "").split(",").map((part) => part.split(";")[0]);
  return <GuestFormPage hotel={hotel} code={code} open={open} language={preferredLanguage(accepted)} today={toHotelDateTimeValue(new Date()).slice(0, 10)} />;
}
