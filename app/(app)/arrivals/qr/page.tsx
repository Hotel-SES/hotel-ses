import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { renderSVG } from "uqr";
import { GUEST_PATH } from "@/lib/checkin";
import { can } from "@/lib/permissions";
import { requireRoute } from "@/lib/server/session";
import { createClient } from "@/utils/supabase/server";
import { QrClient } from "./QrClient";

export const metadata: Metadata = { title: "QR code des arrivées" };

export default async function QrPage() {
  const session = await requireRoute("/arrivals");
  const { data, error } = await createClient(await cookies()).from("hotels").select("checkin_code").limit(1).single();
  if (error) throw new Error(`Could not load the guest form's code: ${error.message}`);
  const code = data.checkin_code as string | null;
  const sent = await headers();
  const host = sent.get("x-forwarded-host") ?? sent.get("host") ?? "";
  const address = code ? `${sent.get("x-forwarded-proto") ?? "https"}://${host}${GUEST_PATH}${code}` : null;
  return <QrClient code={code} address={address} svg={address ? renderSVG(address, { ecc: "Q", border: 2 }) : null} canManage={can(session.rights, "hotel.manage")} />;
}
