"use server";

import { formatSpan, isDate } from "@/lib/calendar";
import { ok, record, refuse } from "@/lib/server/actions-kit";
import { notify } from "@/lib/server/notify";
import { loadReportReaders } from "@/lib/server/reports";
import { deny, getOwnStaffId, getSession } from "@/lib/server/session";

/** « Envoyer »: the direction or HR gets an alert that opens Analyses on this period. */
export async function sendReport(input: { from: string; to: string; staffIds: number[] }) {
  const denied = await deny("analytics.view");
  if (denied) return denied;
  const { from, to, staffIds } = input ?? {};
  if (!isDate(from) || !isDate(to) || from > to) return refuse("Période non valide.");
  if (!Array.isArray(staffIds)) return refuse("Choisissez au moins une personne.");
  const readers = (await loadReportReaders(await getOwnStaffId())).filter((r) => staffIds.includes(r.id));
  if (!readers.length) return refuse("Choisissez au moins une personne.");

  const session = await getSession();
  await notify(
    readers.map((r) => r.id),
    { kind: "report.sent", title: `Rapport : ${formatSpan(from, to)}`, body: `Envoyé par ${session?.displayName ?? ""}`, link: `/analytics?${new URLSearchParams({ period: "custom", from, to })}` }
  );
  await record("report.send", null, { from, to, to_names: readers.map((r) => r.full_name) });
  return ok({ names: readers.map((r) => r.full_name) });
}
