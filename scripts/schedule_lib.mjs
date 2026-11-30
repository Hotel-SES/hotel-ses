/**
 * The usual working week for scripts: table work_schedule, one row per employee and
 * weekday (ISO: 1 = lundi) with a start and an end; no row is a day off.
 */

/** Hours of the three standard shifts, used for the starting pattern and for the old roster. */
export const SHIFT_HOURS = {
  MORNING: ["07:00", "15:00"],
  EVENING: ["15:00", "23:00"],
  NIGHT: ["23:00", "07:00"],
};

/**
 * Starting pattern, by position in the staff list (ordered by id) and job: two days off a
 * week, front desk and housekeeping alternating morning and evening, security and
 * maintenance with a night every third day, everyone else on mornings.
 * Returns { 1: "MORNING", … 7: "OFF" }.
 */
export function startingWeek(index, role) {
  const week = {};
  for (let d = 0; d < 7; d++) {
    week[d + 1] =
      (index + d) % 7 === 0 || (index + d) % 7 === 6
        ? "OFF"
        : ["receptionist", "housekeeper"].includes(role)
          ? d % 2 === 0 ? "MORNING" : "EVENING"
          : ["security_officer", "maintenance"].includes(role)
            ? d % 3 === 0 ? "NIGHT" : "MORNING"
            : "MORNING";
  }
  return week;
}

/** The work_schedule rows of a week of named shifts (days off give no row). */
export function scheduleRows(staffId, week) {
  return Object.entries(week)
    .filter(([weekday, shift]) => SHIFT_HOURS[shift] && Number(weekday) >= 1 && Number(weekday) <= 7)
    .map(([weekday, shift]) => ({ staff_id: staffId, weekday: Number(weekday), start_time: SHIFT_HOURS[shift][0], end_time: SHIFT_HOURS[shift][1] }));
}

/** Ids of the employees who already have hours on file. */
export async function staffWithSchedule(db) {
  const { data, error } = await db.from("work_schedule").select("staff_id");
  if (error) throw new Error(`read work_schedule: ${error.message}`);
  return new Set(data.map((r) => r.staff_id));
}

export async function writeSchedule(db, rows) {
  if (!rows.length) return;
  const { error } = await db.from("work_schedule").upsert(rows, { onConflict: "staff_id,weekday" });
  if (error) throw new Error(`write work_schedule: ${error.message}`);
}
