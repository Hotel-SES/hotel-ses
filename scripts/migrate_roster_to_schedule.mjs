/**
 * One-off: moves the weekly roster that was saved in Storage (bucket "hotel-data",
 * roster/<staffId>.json = { "1": "MORNING", … "7": "OFF" }) into the table
 * work_schedule, as exact hours (Matin 07:00–15:00, Soir 15:00–23:00, Nuit 23:00–07:00,
 * Repos = no row). Employees who already have hours in the table are left alone, so it
 * is safe to run again. The Storage files are not deleted: the app no longer reads them.
 *
 *   node scripts/migrate_roster_to_schedule.mjs
 *
 * Needs SUPABASE_SECRET_KEY in .env.local.
 */
import { adminClient } from "./accounts_lib.mjs";
import { scheduleRows, staffWithSchedule, writeSchedule } from "./schedule_lib.mjs";

const db = adminClient();
const { data: files, error } = await db.storage.from("hotel-data").list("roster", { limit: 1000 });
if (error) {
  console.log(`No saved roster to move (${error.message}).`);
  process.exit(0);
}

const { data: staff, error: staffError } = await db.from("staff").select("id");
if (staffError) throw new Error(`read staff: ${staffError.message}`);
const known = new Set(staff.map((s) => s.id));
const done = await staffWithSchedule(db);

let moved = 0;
let shifts = 0;
let skipped = 0;
for (const file of files) {
  const staffId = Number(file.name.replace(/\.json$/, ""));
  if (!known.has(staffId) || done.has(staffId)) {
    skipped++;
    continue;
  }
  const { data, error: readError } = await db.storage.from("hotel-data").download(`roster/${file.name}`);
  if (readError) throw new Error(`read roster ${file.name}: ${readError.message}`);
  const rows = scheduleRows(staffId, JSON.parse(await data.text()));
  await writeSchedule(db, rows);
  moved++;
  shifts += rows.length;
}
console.log(`${moved} week(s) moved (${shifts} working days); ${skipped} file(s) skipped (employee gone, or hours already on file).`);
