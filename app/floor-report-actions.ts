"use server";

import { SAVE_REFUSED, isBlank, readReport, signProblem, type FloorReportContent } from "@/lib/floor-report";
import { isDate } from "@/lib/calendar";
import { db, failed, ok, record, refuse, revalidateApp } from "@/lib/server/actions-kit";
import { stale } from "@/lib/server/clash";
import { loadDayReports } from "@/lib/server/floor-reports";
import { notifyFloorReportSigned } from "@/lib/server/notify";
import { deny, getOwnStaffId } from "@/lib/server/session";
import type { HotelRoom } from "@/utils/roomsData";

type Saved = { result: string; id: number; version: number; updated_at: string };

async function save(day: string, content: FloorReportContent, seen: string | null, sign: boolean) {
  const { data, error } = await (await db()).rpc("save_floor_report", { p_day: day, p_content: content, p_seen: seen, p_sign: sign });
  if (error) return failed("save the floor report", error);
  const saved = data as Saved;
  return saved.result === "ok" ? ok(saved) : stale(SAVE_REFUSED[saved.result] ?? SAVE_REFUSED.changed);
}

const validCall = (day: unknown, seen: unknown) => isDate(day) && (seen === null || typeof seen === "string");

export async function saveFloorReportDraft(day: string, content: FloorReportContent, seen: string | null) {
  const denied = await deny("floor_reports.write");
  if (denied) return denied;
  if (!validCall(day, seen)) return refuse("Rapport non valide.");
  return save(day, readReport(content), seen, false);
}

export async function signFloorReport(day: string, content: FloorReportContent, seen: string | null) {
  const denied = await deny("floor_reports.write");
  if (denied) return denied;
  if (!validCall(day, seen)) return refuse("Rapport non valide.");
  const report = readReport(content);
  if (isBlank(report)) return refuse("Le rapport est vide.");
  const [{ data: rooms, error }, reports] = await Promise.all([(await db()).from("rooms").select("*"), loadDayReports(day)]);
  if (error) return failed("read the rooms of the floor report", error);
  const problem = signProblem(report, rooms as HotelRoom[], reports.find((r) => r.status === "SIGNED")?.content);
  if (problem) return refuse(problem);
  const saved = await save(day, report, seen, true);
  if (!saved.success) return saved;
  await record("floor_report.sign", saved.data.id, { day, version: saved.data.version });
  await notifyFloorReportSigned(day, saved.data.version);
  revalidateApp();
  return saved;
}

export async function dropFloorReportDraft(day: string) {
  const denied = await deny("floor_reports.write");
  if (denied) return denied;
  if (!isDate(day)) return refuse("Rapport non valide.");
  const { error } = await (await db()).from("floor_reports").delete().eq("day", day).eq("status", "DRAFT");
  if (error) return failed("drop the floor report draft", error);
  revalidateApp();
  return ok();
}

export async function markFloorReportRead() {
  const denied = await deny("floor_reports.view");
  if (denied) return denied;
  const staffId = await getOwnStaffId();
  if (staffId === null) return ok();
  const { error } = await (await db()).from("notifications").update({ read_at: new Date().toISOString() }).eq("staff_id", staffId).eq("kind", "floor_report.signed").is("read_at", null);
  if (error) return failed("mark the floor report read", error);
  revalidateApp();
  return ok();
}
