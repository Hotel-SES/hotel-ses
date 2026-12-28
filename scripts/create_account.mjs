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
