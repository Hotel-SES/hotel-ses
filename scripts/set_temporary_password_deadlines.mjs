/**
 * Gives a deadline to every temporary password handed out before deadlines existed
 * (the app now refuses a temporary password after TEMPORARY_PASSWORD_DAYS). Accounts
 * that already have one, or that chose their own password, are left alone.
 * Prints what it would do; writes only with --apply. Safe to run again.
 *
 *   node scripts/set_temporary_password_deadlines.mjs [--apply]
 */
import { adminClient, temporaryPasswordExpiry } from "./accounts_lib.mjs";

const apply = process.argv.includes("--apply");
const admin = adminClient();
const { data: people, error } = await admin.from("staff").select("user_id, username").eq("must_change_password", true).not("user_id", "is", null).order("username");
if (error) {
  console.error(`Could not read accounts: ${error.message}`);
  process.exit(1);
}

const deadline = temporaryPasswordExpiry();
let pending = 0;
for (const person of people) {
  const { data, error: readError } = await admin.auth.admin.getUserById(person.user_id);
  if (readError || !data.user) {
    console.log(`skipped ${person.username}: ${readError?.message ?? "no sign-in"}`);
    continue;
  }
  if (data.user.app_metadata?.temporary_password_expires_at) continue;
  pending++;
  if (!apply) {
    console.log(`${person.username}: would expire ${deadline}`);
    continue;
  }
  const { error: writeError } = await admin.auth.admin.updateUserById(person.user_id, { app_metadata: { ...data.user.app_metadata, temporary_password_expires_at: deadline } });
  console.log(writeError ? `failed ${person.username}: ${writeError.message}` : `${person.username}: expires ${deadline}`);
}
console.log(`${pending} of ${people.length} temporary password(s) without a deadline${apply ? " updated" : " (dry run: add --apply to write)"}.`);
