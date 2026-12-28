import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { adminClient, authEmail, giveSignIn, jobAccess, proposeUsername } from "./accounts_lib.mjs";
import { FIRST_NAMES, LAST_NAMES } from "./tunisian_names_data.mjs";

const PLACEHOLDER = /^Démo\b/i;
const NOT_A_NAME = /^demo\./;
const GONE = "Ancien collaborateur";

const admin = adminClient();
const read = async () => {
  const { data, error } = await admin.from("staff").select("id, full_name, department, role, user_id, username, app_role").order("id");
  if (error) throw new Error(`read staff: ${error.message}`);
  return data;
};
const setAuth = async (userId, change) => {
  const { data, error } = await admin.auth.admin.getUserById(userId);
  if (error || !data.user) throw new Error(`read sign-in ${userId}: ${error?.message}`);
  const { error: writeError } = await admin.auth.admin.updateUserById(userId, change(data.user));
  if (writeError) throw new Error(`update sign-in ${userId}: ${writeError.message}`);
};

let staff = await read();
const names = new Set(staff.map((s) => s.full_name));
let renamed = 0;
for (const person of staff.filter((s) => PLACEHOLDER.test(s.full_name))) {
  let name = "";
  for (let i = 0; i < FIRST_NAMES.length * LAST_NAMES.length && !name; i++) {
    const candidate = `${FIRST_NAMES[(person.id * 7 + i) % FIRST_NAMES.length]} ${LAST_NAMES[(person.id * 11 + i * 3) % LAST_NAMES.length]}`;
    if (!names.has(candidate)) name = candidate;
  }
  const { error } = await admin.from("staff").update({ full_name: name }).eq("id", person.id);
  if (error) throw new Error(`rename ${person.full_name}: ${error.message}`);
  if (person.user_id) await setAuth(person.user_id, (user) => ({ user_metadata: { ...user.user_metadata, display_name: name } }));
  names.add(name);
  renamed++;
  console.log(`name: "${person.full_name}" -> "${name}"`);
}

staff = await read();
const taken = new Set(staff.map((s) => s.username).filter(Boolean));
let created = 0;
for (const person of staff.filter((s) => !s.user_id && s.full_name !== GONE)) {
  const username = proposeUsername(person.full_name, taken);
  const result = await giveSignIn(admin, { staffId: person.id, username, role: await jobAccess(admin, person.role), displayName: person.full_name });
  if (!result.created) throw new Error(`account for ${person.full_name}: ${result.reason}`);
  taken.add(username);
  created++;
}

staff = await read();
const moved = new Map();
for (const person of staff.filter((s) => s.user_id && NOT_A_NAME.test(s.username ?? ""))) {
  taken.delete(person.username);
  const username = proposeUsername(person.full_name, taken);
  await setAuth(person.user_id, () => ({ email: authEmail(username), email_confirm: true }));
  await setAuth(person.user_id, (user) => ({ app_metadata: { ...user.app_metadata, username } }));
  const { error } = await admin.from("staff").update({ username }).eq("id", person.id);
  if (error) throw new Error(`rename ${person.username}: ${error.message}`);
  taken.add(username);
  moved.set(person.username, username);
  console.log(`username: ${person.username} -> ${username} (${person.full_name})`);
}

const FILE = "demo-accounts.local.txt";
if (existsSync(FILE)) {
  staff = await read();
  const byUsername = new Map(staff.map((s) => [s.username, s]));
  const lines = ["# username\taccess role\tname\tpassword (a line marked * is still a temporary password: it is changed at first sign-in)"];
  for (const line of readFileSync(FILE, "utf8").split(/\r?\n/)) {
    if (!line.trim() || line.startsWith("#")) continue;
    const parts = line.split(/\t+/);
    const old = parts[0];
    const password = parts[parts.length - 1];
    const username = moved.get(old) ?? old;
    const person = byUsername.get(username);
    if (!person) continue;
    lines.push(`${username}\t${person.app_role}\t${person.full_name}\t${password}`);
  }
  writeFileSync(FILE, lines.join("\n") + "\n");
  console.log(`${FILE} rewritten (${lines.length - 1} sign-in(s)).`);
}

staff = await read();
const without = staff.filter((s) => !s.user_id && s.full_name !== GONE).length;
console.log(`${renamed} name(s) replaced, ${created} account(s) created, ${moved.size} username(s) changed. Employees without an account: ${without}.`);
