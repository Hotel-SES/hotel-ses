/**
 * The hotel's setup, kept apart from what people do in the app.
 *
 *   node scripts/hotel_defaults.mjs save
 *     writes supabase/defaults.sql from the database: the hotel and its deadlines, services, lists (problems, jobs,
 *     blocks, channels), rights, rooms and hotel-wide groups. Safe to run on any database: it only adds.
 *
 *   node scripts/hotel_defaults.mjs reset --keep=<username,…>
 *     tries the reset (scripts/reset_for_production.sql) and undoes it: shows what would be left.
 *   node scripts/hotel_defaults.mjs reset --keep=<username,…> --confirm="<hotel name>"
 *     does it. Every request, message, guest, schedule and log line goes, with every account not kept. No undo.
 *
 * Needs SUPABASE_SECRET_KEY in .env.local and the Supabase CLI linked to the project.
 */
import { spawnSync } from "node:child_process";
import { readFileSync, rmSync, writeFileSync } from "node:fs";
import { adminClient } from "./accounts_lib.mjs";

const [command, ...args] = process.argv.slice(2);
const option = (name) => args.find((a) => a.startsWith(`--${name}=`))?.slice(name.length + 3);
const fail = (message) => {
  console.error(message);
  process.exit(1);
};
const db = adminClient();

async function rows(table, columns, ...order) {
  let query = db.from(table).select(columns);
  for (const column of order) query = query.order(column);
  const { data, error } = await query;
  if (error) fail(`Could not read ${table}: ${error.message}`);
  if (data.length >= 1000) fail(`${table}: more rows than one read returns`);
  return data;
}

const literal = (v) => (v === null ? "null" : typeof v === "string" ? `'${v.replaceAll("'", "''")}'` : String(v));
const HOTEL_COLUMNS = "name, description, city, country, room_sides_by_parity, deadline_emergency, deadline_high, deadline_standard, deadline_direction";
const HOTEL = "(select min(id) from public.hotels)";
/** One insert per table; the hotel is whichever this database has. */
const insert = (table, columns, list) =>
  `insert into public.${table} (hotel_id, ${columns.join(", ")}) values\n${list.map((r) => `  (${[HOTEL, ...columns.map((c) => literal(r[c]))].join(", ")})`).join(",\n")}\non conflict do nothing;\n`;

async function save() {
  const [hotel] = await rows("hotels", HOTEL_COLUMNS, "id");
  const table = async (name, columns, ...order) => insert(name, columns, await rows(name, columns.join(", "), ...order));
  const groups = (await rows("conversations", "name, automatic, department", "id")).filter((g) => g.automatic && !g.department);
  const parts = [
    "-- Written by `node scripts/hotel_defaults.mjs save`: the hotel's setup. Only adds what is missing.\nbegin;\n",
    `insert into public.hotels (${HOTEL_COLUMNS})\n  select ${Object.values(hotel).map(literal).join(", ")} where not exists (select 1 from public.hotels);\n`,
    await table("departments", ["code", "name", "description", "receives_requests", "system", "archived_at"], "code"),
    await table("list_items", ["list", "department", "code", "label", "position", "access_role", "locked", "archived_at", "resolve_minutes"], "list", "department", "position", "code"),
    await table("role_capabilities", ["role", "capability"], "role", "capability"),
    await table("rooms", ["room_number", "floor", "block", "qr_code_hash"], "room_number"),
    insert("conversations", ["kind", "name", "automatic"], groups.map((g) => ({ kind: "group", ...g }))),
    "commit;\n",
  ];
  writeFileSync("supabase/defaults.sql", parts.join("\n"));
  console.log("Saved supabase/defaults.sql");
}

function sql(text, ...flags) {
  const file = "hotel_defaults.tmp.sql";
  writeFileSync(file, text);
  const run = spawnSync("supabase", ["db", "query", "--remote", ...flags, "-f", file], { encoding: "utf8" });
  rmSync(file);
  let result;
  try {
    result = JSON.parse(run.stdout);
  } catch {
    fail(run.error?.message ?? (run.stderr || run.stdout));
  }
  if (!result.rows) fail(result.error?.message ?? run.stdout);
  return result.rows;
}

async function reset() {
  const keep = (option("keep") ?? "").split(",").filter(Boolean);
  if (!keep.length || keep.some((u) => !/^[a-z0-9][a-z0-9._-]{2,31}$/.test(u))) fail("Name the accounts that stay: --keep=prenom.nom,prenom.nom");
  const confirm = option("confirm");
  const [hotel] = await rows("hotels", "name", "id");
  if (confirm !== undefined && confirm !== hotel.name) fail(`--confirm must be the hotel's name: "${hotel.name}"`);

  // read first: the rows that name the files go with the reset
  const files = confirm === undefined ? [] : sql("select bucket_id, name from storage.objects where bucket_id <> 'hotel-public';", "--read-only");
  const [left] = sql(
    `begin;\nselect set_config('maho.keep', '${keep.join(",")}', true);\n${readFileSync("scripts/reset_for_production.sql", "utf8")}\n${confirm === undefined ? "rollback" : "commit"};\n`,
    "--yes",
  );
  console.log(confirm === undefined ? "Trial only, nothing changed. The reset would leave:" : "Reset done. Left:");
  console.table(left);

  for (const bucket of new Set(files.map((f) => f.bucket_id))) {
    const names = files.filter((f) => f.bucket_id === bucket).map((f) => f.name);
    for (let i = 0; i < names.length; i += 100) {
      const { error } = await db.storage.from(bucket).remove(names.slice(i, i + 100));
      if (error) fail(`Could not remove the files of ${bucket}: ${error.message}`);
    }
    console.log(`${bucket}: ${names.length} files removed`);
  }
}

if (command === "save") await save();
else if (command === "reset") await reset();
else fail("Use: node scripts/hotel_defaults.mjs save | reset --keep=<username,…> [--confirm=\"<hotel name>\"]");
