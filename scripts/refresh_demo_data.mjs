/**
 * Makes the demo data coherent and current (scripts/demo_refresh_lib.mjs): every
 * request has an author, someone of its service, who took it and who resolved it,
 * with times in order; guests "staying" have not already left; every employee has a
 * phone, skills and a usual week; every service has a head who works in it; the
 * calendar and the messaging have something to show.
 *
 * Demo data ages: guests' stays end, so run this before a demonstration. It fixes only
 * what is wrong, so running it twice changes nothing the second time.
 *
 *   node scripts/refresh_demo_data.mjs
 *
 * Demo data only. Needs SUPABASE_SECRET_KEY in .env.local.
 */
import { adminClient } from "./accounts_lib.mjs";
import { refreshDemoData } from "./demo_refresh_lib.mjs";

console.log("Demo data:");
await refreshDemoData(adminClient());
