import { readFileSync, readdirSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { unaccent } from "@electric-sql/pglite/contrib/unaccent";
import { afterAll, afterEach, beforeAll, beforeEach, expect } from "vitest";

const BEFORE_MIGRATIONS = ["hotel_rooms", "migrations_roles_upgrade", "migrations_department_crud", "migrations_expand_departments", "migrations_accounts", "migrations_realtime"];

const PEOPLE = {
  admin: { role: "master", department: "MANAGEMENT", access: "admin" },
  it: { role: "it_manager", department: "MANAGEMENT", access: "it" },
  gm: { role: "manager", department: "MANAGEMENT", access: "gm" },
  rh: { role: "hr_specialist", department: "HUMAN_RESOURCES", access: "rh" },
  reception: { role: "receptionist", department: "RECEPTION", access: "reception" },
  techChef: { role: "maintenance", department: "TECHNICAL", access: "maintenance", chef: true },
  tech: { role: "maintenance", department: "TECHNICAL", access: "maintenance" },
  tech2: { role: "maintenance", department: "TECHNICAL", access: "maintenance" },
  houseChef: { role: "governance", department: "HOUSEKEEPING", access: "housekeeping", chef: true },
  maid: { role: "housekeeper", department: "HOUSEKEEPING", access: "housekeeping" },
  marketing: { role: "responsable-marketing", department: "SALES_AND_MARKETING", access: "marketing" },
  waiter: { role: "waiter", department: "FOOD_AND_BEVERAGE", access: "staff" },
} as const;

export type Person = keyof typeof PEOPLE;
type Row = Record<string, unknown>;

const supabase = new URL("../../supabase/", import.meta.url);
const read = (file: string, base: URL = supabase) => readFileSync(new URL(file, base), "utf8");
const withoutPlatformExtensions = (sql: string) => sql.replace(/create extension if not exists pg_(cron|net)[^;]*;/gi, "");

async function build() {
  const db = await PGlite.create({ extensions: { unaccent } });
  await db.exec(read("platform.sql", new URL(import.meta.url)));
  const files = [...BEFORE_MIGRATIONS.map((name) => `${name}.sql`), ...readdirSync(new URL("migrations/", supabase)).sort().map((name) => `migrations/${name}`), "defaults.sql"];
  for (const file of files) {
    try {
      await db.exec(withoutPlatformExtensions(read(file)));
    } catch (error) {
      throw new Error(`${file}: ${(error as Error).message}`);
    }
  }
  return db;
}

export function useDatabase() {
  let db: PGlite;
  const ids = {} as Record<Person, number>;
  const users = {} as Record<Person, string>;

  const rows = async <T = Row>(sql: string, params: unknown[] = []) => (await db.query<T>(sql, params)).rows;
  const value = async <T>(sql: string, params: unknown[] = []) => Object.values((await rows<Row>(sql, params))[0] ?? {})[0] as T;

  async function inRole<T>(role: string, claims: object, run: () => Promise<T>): Promise<T> {
    await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify(claims)]);
    await db.exec(`set local role ${role}`);
    const result = await run();
    await db.exec("reset role; select set_config('request.jwt.claims', '', true)");
    return result;
  }

  async function refused(run: () => Promise<unknown>, reason: RegExp) {
    await db.exec("savepoint attempt");
    let error: Error | null = null;
    try {
      await run();
    } catch (e) {
      error = e as Error;
    }
    await db.exec("rollback to savepoint attempt");
    expect(error?.message ?? "accepted").toMatch(reason);
  }

  beforeAll(async () => {
    db = await build();
    for (const [name, person] of Object.entries(PEOPLE)) {
      const user = await value<string>("insert into auth.users (email) values ($1) returning id", [`${name}@test.invalid`]);
      users[name as Person] = user;
      ids[name as Person] = await value<number>(
        "insert into public.staff (full_name, role, department, app_role, username, user_id, is_supervisor) values ($1, $2, $3, $4, $5, $6, $7) returning id",
        [name, person.role, person.department, person.access, `test.${name.toLowerCase()}`, user, "chef" in person],
      );
    }
  }, 120_000);
  beforeEach(async () => void (await db.exec("begin")));
  afterEach(async () => void (await db.exec("rollback")));
  afterAll(async () => void (await db?.close()));

  return {
    ids,
    rows,
    value,
    refused,
    as: <T>(person: Person, run: () => Promise<T>) => inRole("authenticated", { sub: users[person], role: "authenticated" }, run),
    signedOut: <T>(run: () => Promise<T>) => inRole("anon", { role: "anon" }, run),
    server: <T>(run: () => Promise<T>) => inRole("service_role", { role: "service_role" }, run),
  };
}
