"use server";

import { headers } from "next/headers";
import { checkBotId } from "botid/server";
import { CONSENT_VERSION, checkParty, isCheckinCode, isCheckinLanguage, isSignature, type GuestDraft, type GuestProblems } from "@/lib/checkin";
import { toHotelDateTimeValue } from "@/lib/datetime";
import { senderKey } from "@/lib/sender";
import { createAdminClient } from "@/utils/supabase/admin";

export type SubmitResult = { state: "closed" | "busy" | "failed" } | { state: "received"; code: string } | { state: "problems"; problems: GuestProblems[] };

async function sentByRobot(): Promise<boolean> {
  if (!process.env.VERCEL) return false;
  try {
    return (await checkBotId()).isBot;
  } catch (error) {
    console.error("Failed to check whether a guest form comes from a robot:", error);
    return false;
  }
}

export async function submitGuestForm(code: string, language: string, people: GuestDraft[], signature: string, consent: boolean): Promise<SubmitResult> {
  if (typeof code !== "string" || !isCheckinCode(code)) return { state: "closed" };
  if (consent !== true || !isCheckinLanguage(language) || !isSignature(signature)) return { state: "failed" };
  const checked = checkParty(people, toHotelDateTimeValue(new Date()).slice(0, 10));
  if ("problems" in checked) return { state: "problems", problems: checked.problems };
  if (await sentByRobot()) return { state: "busy" };
  const { data, error } = await createAdminClient().rpc("submit_guest_checkin", {
    p_code: code,
    p_people: checked.people,
    p_language: language,
    p_signature: signature,
    p_consent_version: CONSENT_VERSION,
    p_sender: senderKey((await headers()).get("x-forwarded-for"), process.env.SUPABASE_SECRET_KEY ?? ""),
  });
  if (error) {
    console.error("Failed to save a guest form:", error.code);
    return { state: "failed" };
  }
  const saved = data as { state?: string; code?: string } | null;
  if (saved?.state === "received" && saved.code) return { state: "received", code: saved.code };
  return { state: saved?.state === "closed" || saved?.state === "busy" ? saved.state : "failed" };
}
