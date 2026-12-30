import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { CAPABILITIES, defaultCapabilities } from "@/lib/permissions";
import { ROLES } from "@/lib/roles";
import { useDatabase, type Person } from "./database";

const { as, ids, refused, rows, server, signedOut, value } = useDatabase();

describe("rights", () => {
  it("start the same in the database and in the app", async () => {
    const stored = await rows<{ role: string; capability: string }>("select role, capability from public.role_capabilities");
    for (const role of ROLES.filter((r) => r !== "admin")) {
      expect([role, stored.filter((s) => s.role === role).map((s) => s.capability).sort()]).toEqual([role, defaultCapabilities(role).sort()]);
    }
  });

  it("are all the admin's, without being stored", async () => {
    expect(await value("select count(*)::int from public.role_capabilities where role = 'admin'")).toBe(0);
    for (const capability of CAPABILITIES) expect(await as("admin", () => value("select public.app_can($1)", [capability]))).toBe(true);
  });

  it("are changed by the admin alone", async () => {
    const seen = defaultCapabilities("staff");
    await refused(() => as("it", () => rows("select * from public.set_role_rights('staff', $1, $2)", [seen, seen])), /not allowed/);
  });

  it("are not overwritten from an old screen", async () => {
    const seen = defaultCapabilities("staff");
    const save = (rights: string[], shown: string[]) => as("admin", async () => (await rows<{ stale: boolean }>("select * from public.set_role_rights('staff', $1, $2)", [rights, shown]))[0].stale);
    expect(await save([...seen, "requests.view"], seen)).toBe(false);
    expect(await save(seen.slice(1), seen)).toBe(true);
    expect(await as("waiter", () => value("select public.app_can('requests.view')"))).toBe(true);
  });

  it("end with the account", async () => {
    await value("update public.staff set is_active = false where id = $1 returning id", [ids.gm]);
    expect(await as("gm", () => value("select public.app_can('rooms.view')"))).toBe(false);
    expect(await as("gm", () => rows("select id from public.staff"))).toEqual([]);
  });
});

describe("someone not signed in", () => {
  it("reads the hotel's name, never its settings", async () => {
    expect(await signedOut(() => rows("select id, name from public.hotels"))).toHaveLength(1);
    await refused(() => signedOut(() => rows("select room_sides_by_parity from public.hotels")), /permission denied/);
    await refused(() => signedOut(() => rows("select deadline_high from public.hotels")), /permission denied/);
  });

  it("reads and changes nothing else", async () => {
    const tables = (await rows<{ relname: string }>("select relname from pg_class where relkind = 'r' and relnamespace = 'public'::regnamespace and relname <> 'hotels' order by 1")).map((t) => t.relname);
    expect(tables.length).toBeGreaterThan(20);
    const open: string[] = [];
    for (const table of tables) {
      if (await value<boolean>("select not relrowsecurity from pg_class where oid = ('public.' || $1)::regclass", [table])) open.push(table);
    }
    const policies = await rows("select tablename, policyname from pg_policies where schemaname = 'public' and tablename <> 'hotels' and ('anon' = any (roles) or 'public' = any (roles))");
    expect({ open, policies }).toEqual({ open: [], policies: [] });
  });
});

describe("the activity log", () => {
  const add = (person: Person) => value<string>("insert into public.activity_log (actor_user_id, actor_staff_id, actor_name, action, entity) select user_id, id, full_name, 'test', 'test' from public.staff where id = $1", [ids[person]]);

  it("is never changed or erased, not even by the server", async () => {
    await add("reception");
    await refused(() => rows("update public.activity_log set action = 'autre'"), /insert-only/);
    await refused(() => rows("delete from public.activity_log"), /insert-only/);
    await refused(() => rows("truncate public.activity_log"), /insert-only/);
    await refused(() => server(() => rows("delete from public.activity_log")), /insert-only|permission denied/);
  });

  it("takes lines from the server alone", async () => {
    for (const who of ["waiter", "reception", "admin"] as const) for (const name of [who, "rh"] as const) await refused(() => as(who, () => add(name)), /permission denied/);
    await server(() => add("reception"));
  });
});

describe("an administrator's record", () => {
  const change = (who: Person, set: string, target: Person = "admin") => as(who, () => rows(`update public.staff set ${set} where id = $1 returning id`, [ids[target]]));
  const remove = (who: Person, target: Person) => as(who, () => rows("delete from public.staff where id = $1 returning id", [ids[target]]));

  it("is changed or removed by an administrator alone", async () => {
    await refused(() => remove("rh", "admin"), /Seul un administrateur/);
    for (const set of ["full_name = 'Autre'", "phone_number = '0'", "department = 'RECEPTION', role = 'receptionist'"]) await refused(() => change("rh", set), /Seul un administrateur/);
    expect(await change("admin", "full_name = 'Autre'")).toHaveLength(1);
    expect(await server(() => rows("delete from public.staff where id = $1 returning id", [ids.admin]))).toHaveLength(1);
  });

  it("still lets RH mark them present or absent", async () => {
    expect(await change("rh", "shift_status = 'OFF_SHIFT', is_present = false, last_clock_in = now()")).toHaveLength(1);
  });

  it("leaves RH in charge of everyone else", async () => {
    expect(await change("rh", "full_name = 'Autre'", "waiter")).toHaveLength(1);
    expect(await remove("rh", "waiter")).toHaveLength(1);
  });
});

describe("chefs", () => {
  const chefs = () => rows<{ id: number }>("select id from public.staff where department = 'TECHNICAL' and is_supervisor");

  it("are named by the server alone", async () => {
    await refused(() => as("rh", () => value("update public.staff set is_supervisor = true where id = $1 returning id", [ids.tech])), /permission denied/);
  });

  it("are one per service: naming another replaces the first", async () => {
    await server(() => value("update public.staff set is_supervisor = true where id = $1 returning id", [ids.tech]));
    expect(await chefs()).toEqual([{ id: ids.tech }]);
  });

  it("are no longer chef after moving to another service", async () => {
    await server(() => value("update public.staff set department = 'HOUSEKEEPING', role = 'housekeeper' where id = $1 returning id", [ids.techChef]));
    expect(await value("select is_supervisor from public.staff where id = $1", [ids.techChef])).toBe(false);
    expect(await value("select is_supervisor from public.staff where id = $1", [ids.houseChef])).toBe(true);
  });
});

describe("the hotel's lists", () => {
  it("never archive a service the app relies on, nor change a service's code", async () => {
    await refused(() => as("it", () => value("update public.departments set archived_at = now() where code = 'TECHNICAL' returning id")), /ne peut pas être archivé/);
    await refused(() => rows("update public.departments set code = 'AUTRE' where code = 'SECURITY'"), /ne change pas/);
  });

  it("never delete an item: old requests keep its name", async () => {
    await refused(async () => {
      const gone = await as("it", () => rows("delete from public.list_items where code = 'Towels' returning id"));
      if (!gone.length) throw new Error("nothing deleted");
    }, /permission denied|nothing deleted/);
  });

  it("give admin access through the Administrateur job alone", async () => {
    await refused(() => as("it", () => value("update public.list_items set access_role = 'admin' where list = 'job' and code = 'waiter' returning id")), /Administrateur|permission denied/);
    await refused(() => as("admin", () => value("update public.list_items set label = 'Autre' where list = 'job' and code = 'master' returning id")), /protégé/);
  });
});

describe("live updates", () => {
  it("cover every table the app listens to: one missing refuses the whole channel", async () => {
    const source = ["components/app/RealtimeRefresh.tsx", "components/app/LiveBadges.tsx", "components/app/NotificationBell.tsx"].map((file) => readFileSync(new URL(`../../${file}`, import.meta.url), "utf8"));
    const listed = [...source[0].match(/const TABLES = \[([^\]]+)\]/)![1].matchAll(/"([a-z_]+)"/g)].map((m) => m[1]);
    const inline = source.flatMap((text) => [...text.matchAll(/table: "([a-z_]+)"/g)].map((m) => m[1]));
    const published = (await rows<{ tablename: string }>("select tablename from pg_publication_tables where pubname = 'supabase_realtime'")).map((t) => t.tablename);
    expect(listed.length).toBeGreaterThan(5);
    expect(inline).toContain("notifications");
    expect(published).toEqual(expect.arrayContaining([...listed, ...inline]));
  });
});
