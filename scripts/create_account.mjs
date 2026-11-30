/**
 * Adds one person: their employee record and their account. Use it once to add the
 * first administrator; afterwards people are added from Comptes or Personnel, in the app.
 *
 *   node scripts/create_account.mjs --role admin --name "Prénom Nom"
 *
 * The username is prenom.nom, taken from the name (pass --username to choose another).
 *
 * The temporary password is printed once, in your terminal only. The person chooses
 * their own at first sign-in.
 */
import { adminClient, createAccount, ROLES } from "./accounts_lib.mjs";

const args = Object.fromEntries(
  process.argv
    .slice(2)
    .join(" ")
    .split(/\s*--/)
    .filter(Boolean)
    .map((pair) => {
      const [key, ...rest] = pair.split(" ");
      return [key, rest.join(" ").replace(/^"|"$/g, "")];
    })
);

if (!args.role || !args.name) {
  console.error(`Usage: node scripts/create_account.mjs --role <${ROLES.join("|")}> --name "<Prénom Nom>" [--username <prenom.nom>]`);
  process.exit(1);
}

const result = await createAccount(adminClient(), { username: args.username, role: args.role, displayName: args.name });
if (!result.created) {
  console.error(`Not created: ${result.reason}`);
  process.exit(1);
}
console.log(`${args.name}: account "${result.username}" (${args.role}) created.`);
console.log(`Temporary password (shown once): ${result.password}`);
