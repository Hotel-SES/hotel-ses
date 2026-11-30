/**
 * Demo accounts for client presentations: one per role, on a demo employee of the
 * matching job who has no account yet, else on a new employee record. Additive:
 * existing usernames are skipped.
 *
 *   npm run seed:accounts
 *
 * Passwords are written only to demo-accounts.local.txt (gitignored), never printed.
 */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { adminClient, createAccount } from "./accounts_lib.mjs";

const DEMO = [
  { username: "demo.reception", role: "reception", displayName: "Démo Réception", staffRole: "receptionist" },
  { username: "demo.rh", role: "rh", displayName: "Démo RH", staffRole: "hr_specialist" },
  { username: "demo.direction", role: "gm", displayName: "Démo Direction", staffRole: "manager" },
  { username: "demo.technique", role: "maintenance", displayName: "Démo Technique", staffRole: "maintenance" },
  { username: "demo.gouvernante", role: "housekeeping", displayName: "Démo Gouvernante", staffRole: "governance", isSupervisor: true },
  { username: "demo.etage", role: "housekeeping", displayName: "Démo Étage", staffRole: "housekeeper" },
  { username: "demo.it", role: "it", displayName: "Démo Informatique", staffRole: null },
  { username: "demo.admin", role: "admin", displayName: "Démo Administration", staffRole: null },
];

const admin = adminClient();
const lines = [];
for (const d of DEMO) {
  let staffId = null;
  if (d.staffRole) {
    const { data } = await admin.from("staff").select("id").eq("role", d.staffRole).is("user_id", null).order("id").limit(1).maybeSingle();
    staffId = data?.id ?? null;
  }
  const result = await createAccount(admin, { username: d.username, role: d.role, displayName: d.displayName, staffId, isSupervisor: d.isSupervisor === true });
  if (result.created) {
    lines.push(`${d.username}\t${d.role}\t${result.password}`);
    console.log(`created ${d.username} (${d.role})`);
  } else console.log(`skipped ${d.username}: ${result.reason}`);
}

if (lines.length) {
  const file = "demo-accounts.local.txt";
  const kept = existsSync(file) ? readFileSync(file, "utf8").replace(/\s+$/, "").split(/\r?\n/) : ["# username\trole\ttemporary password (changed at first sign-in)"];
  writeFileSync(file, [...kept, ...lines, ""].join("\n"));
  console.log("Temporary passwords written to demo-accounts.local.txt (gitignored).");
}
