/**
 * Gives every employee who has no working hours on file the starting week
 * (scripts/schedule_lib.mjs). Never changes hours that exist.
 *
 *   node scripts/seed_roster.mjs
 *
 * Needs SUPABASE_SECRET_KEY in .env.local.
 */
import { adminClient } from "./accounts_lib.mjs";
import { scheduleRows, staffWithSchedule, startingWeek, writeSchedule } from "./schedule_lib.mjs";

const db = adminClient();
const done = await staffWithSchedule(db);

const { data: staff, error } = await db.from("staff").select("id, role").order("id", { ascending: true });
if (error) throw new Error(`read staff: ${error.message}`);

let written = 0;
for (const [index, s] of staff.entries()) {
  if (done.has(s.id)) continue;
  await writeSchedule(db, scheduleRows(s.id, startingWeek(index, s.role)));
  written++;
}
console.log(`Horaires enregistrés pour ${written} employé(s) ; ${staff.length - written} avaient déjà les leurs.`);
