/**
 * Makes every sign-in show its employee's name. The session's display name is a copy
 * kept by Supabase Auth; the employee record (staff.full_name) is the source. The app
 * keeps them the same from now on; this aligns accounts created before that.
 * Safe to run again: accounts already right are left alone.
 *
 *   node scripts/sync_account_names.mjs
 */
import { adminClient } from "./accounts_lib.mjs";

const admin = adminClient();
const { data: people, error } = await admin.from("staff").select("user_id, username, full_name").not("user_id", "is", null).order("username");
if (error) {
  console.error(`Could not read accounts: ${error.message}`);
  process.exit(1);
}

let changed = 0;
for (const person of people) {
  const { data, error: readError } = await admin.auth.admin.getUserById(person.user_id);
  if (readError || !data.user) {
    console.log(`skipped ${person.username}: ${readError?.message ?? "no sign-in"}`);
    continue;
  }
  const shown = data.user.user_metadata?.display_name ?? "";
  if (shown === person.full_name) continue;
  const { error: writeError } = await admin.auth.admin.updateUserById(person.user_id, { user_metadata: { ...data.user.user_metadata, display_name: person.full_name } });
  if (writeError) console.log(`failed ${person.username}: ${writeError.message}`);
  else {
    changed++;
    console.log(`${person.username}: "${shown}" -> "${person.full_name}"`);
  }
}
console.log(`${changed} of ${people.length} account(s) updated.`);
