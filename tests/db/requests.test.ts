import { describe, expect, it } from "vitest";
import { useDatabase, type Person } from "./database";

const { as, ids, refused, rows, server, value } = useDatabase();

interface Request {
  department?: string;
  category?: string;
  priority?: string;
  minutesAgo?: number;
  room?: number;
  complaint?: number;
}

const room = (n = 0) => value<number>("select id from public.rooms order by id offset $1 limit 1", [n]);

const newRequest = async ({ department = "TECHNICAL", category = "A/C", priority = "STANDARD", minutesAgo = 0, room: r, complaint }: Request = {}) =>
  value<number>(
    "insert into public.reclamations (room_id, department, category, description, priority, created_at, complaint_id) values ($1, $2, $3, '', $4, now() - make_interval(mins => $5), $6) returning id",
    [r ?? (await room()), department, category, priority, minutesAgo, complaint ?? null],
  );

const state = async (id: number) =>
  (
    await rows<{ status: string; level: number; due: number; alerted: boolean; assigned: number | null; complaint: number | null }>(
      `select status, escalation_level as level, round(extract(epoch from sla_deadline - now()) / 60)::int as due, escalated_at is not null as alerted,
              assigned_staff_id as assigned, complaint_id as complaint
         from public.reclamations where id = $1`,
      [id],
    )
  )[0];

const alerted = async () => (await rows<{ staff_id: number }>("select staff_id from public.notifications where kind = 'request.overdue' order by id")).map((n) => n.staff_id);

const resolve = (id: number, minutesAgo = 0) => value("update public.reclamations set status = 'RESOLVED', resolved_at = now() - make_interval(mins => $2) where id = $1 returning id", [id, minutesAgo]);
const escalate = () => value<number>("select public.escalate_overdue_requests()");

describe("a request's deadline", () => {
  it("comes from its priority", async () => {
    expect((await state(await newRequest({ priority: "EMERGENCY" }))).due).toBe(15);
    expect((await state(await newRequest({ priority: "HIGH" }))).due).toBe(60);
    expect((await state(await newRequest())).due).toBe(240);
  });

  it("follows the problem's own time, and a higher priority never gives more", async () => {
    await value("update public.list_items set resolve_minutes = 30 where list = 'problem' and code = 'Towels' returning id");
    const towels = { department: "HOUSEKEEPING", category: "Towels" };
    expect((await state(await newRequest(towels))).due).toBe(30);
    expect((await state(await newRequest({ ...towels, priority: "HIGH" }))).due).toBe(30);
    expect((await state(await newRequest({ ...towels, priority: "EMERGENCY" }))).due).toBe(15);
    await value("update public.list_items set resolve_minutes = 480 where list = 'problem' and code = 'Towels' returning id");
    expect((await state(await newRequest(towels))).due).toBe(480);
    expect((await state(await newRequest({ ...towels, priority: "HIGH" }))).due).toBe(60);
  });

  it("stays the original one when a resolution is undone, and nobody is alerted twice", async () => {
    const id = await newRequest({ minutesAgo: 250 });
    await escalate();
    const before = await state(id);
    expect(before).toMatchObject({ due: -10, level: 1, alerted: true });
    await as("tech", () => resolve(id));
    await as("tech", () => value("update public.reclamations set status = 'IN_PROGRESS', resolved_at = null where id = $1 returning id", [id]));
    expect(await state(id)).toMatchObject({ status: "IN_PROGRESS", due: -10, level: 1, alerted: true });
    expect(await escalate()).toBe(0);
  });

  it("starts again when the request is reopened", async () => {
    const id = await newRequest({ minutesAgo: 250 });
    await escalate();
    await resolve(id);
    await as("tech", () => value("update public.reclamations set status = 'OPEN', resolved_at = null, reopened_at = now(), reopened_by_staff_id = $2 where id = $1 returning id", [id, ids.tech]));
    expect(await state(id)).toMatchObject({ due: 240, level: 0, alerted: false });
  });

  it("is never set by hand from the app", async () => {
    const id = await newRequest();
    await as("reception", () => value("update public.reclamations set sla_deadline = now() + interval '9 days', escalation_level = 2 where id = $1 returning id", [id]));
    expect(await state(id)).toMatchObject({ due: 240, level: 0 });
  });

  it("counts from the request's start when its priority changes", async () => {
    const id = await newRequest({ minutesAgo: 20 });
    await as("reception", () => value("update public.reclamations set priority = 'HIGH' where id = $1 returning id", [id]));
    expect((await state(id)).due).toBe(40);
  });
});

describe("late requests", () => {
  it("alert the chef once", async () => {
    await newRequest({ minutesAgo: 241 });
    expect(await escalate()).toBe(1);
    expect(await escalate()).toBe(0);
    expect(await alerted()).toEqual([ids.techChef]);
  });

  it("go to the direction once its delay has passed", async () => {
    const id = await newRequest({ minutesAgo: 301 });
    await escalate();
    await escalate();
    await escalate();
    expect(await alerted()).toEqual([ids.techChef, ids.gm]);
    expect((await state(id)).level).toBe(2);
  });

  it("go straight to the direction when the service has no chef", async () => {
    await newRequest({ department: "FOOD_AND_BEVERAGE", category: "Breakfast", minutesAgo: 241 });
    await escalate();
    expect(await alerted()).toEqual([ids.gm]);
  });

  it("alert nobody once resolved", async () => {
    await resolve(await newRequest({ minutesAgo: 999 }));
    expect(await escalate()).toBe(0);
  });
});

describe("the hotel's times", () => {
  const set = (which: string, minutes: number, seen: number) => value<boolean>("select public.set_hotel_deadline($1, $2, $3)", [which, minutes, seen]);

  it("are changed by IT, only from the time the screen showed", async () => {
    expect(await as("it", () => set("high", 90, 60))).toBe(true);
    expect(await as("it", () => set("high", 45, 60))).toBe(false);
    expect(await value("select deadline_high from public.hotels")).toBe(90);
  });

  it("are refused to a role without the right", async () => {
    await refused(() => as("reception", () => set("high", 90, 60)), /not allowed/);
  });

  it("never give an emergency more time than an ordinary request", async () => {
    await refused(() => as("it", () => set("emergency", 480, 15)), /check constraint/);
  });

  it("can be set for one problem", async () => {
    await as("it", () => value("update public.list_items set resolve_minutes = 45 where list = 'problem' and code = 'Towels' returning id"));
    expect(await value("select resolve_minutes from public.list_items where list = 'problem' and code = 'Towels'")).toBe(45);
  });
});

describe("who works on a request", () => {
  it("reopens it within seven days, not after", async () => {
    const recent = await newRequest();
    await resolve(recent, 6 * 1440);
    await value("update public.reclamations set status = 'OPEN' where id = $1 returning id", [recent]);
    const old = await newRequest();
    await resolve(old, 8 * 1440);
    await refused(() => value("update public.reclamations set status = 'OPEN' where id = $1 returning id", [old]), /7 jours/);
  });

  it("lets a technician take and resolve it, never rewrite it", async () => {
    const id = await newRequest();
    await as("tech", () => value("update public.reclamations set status = 'ACKNOWLEDGED', acknowledged_at = now(), assigned_staff_id = $2 where id = $1 returning id", [id, ids.tech]));
    expect((await state(id)).assigned).toBe(ids.tech);
    await refused(() => as("tech", () => value("update public.reclamations set description = 'autre chose' where id = $1 returning id", [id])), /only take, hand over and resolve/);
    await refused(() => as("tech", () => value("update public.reclamations set priority = 'STANDARD', room_id = $2 where id = $1 returning id", [id, 2])), /only take, hand over and resolve/);
  });

  it("lets the chef give a taken request to someone else, without restarting its deadline", async () => {
    const id = await newRequest({ minutesAgo: 30 });
    await as("tech", () => value("update public.reclamations set status = 'IN_PROGRESS', acknowledged_at = now(), assigned_staff_id = $2 where id = $1 returning id", [id, ids.tech]));
    await as("techChef", () => value("update public.reclamations set assigned_staff_id = $2 where id = $1 returning id", [id, ids.tech2]));
    expect(await state(id)).toMatchObject({ status: "IN_PROGRESS", assigned: ids.tech2, due: 210 });
  });

  it("shows each team its own requests only", async () => {
    await newRequest();
    await newRequest({ department: "HOUSEKEEPING", category: "Towels" });
    const seen = (person: Person) => as(person, async () => (await rows<{ department: string }>("select distinct department from public.reclamations order by 1")).map((r) => r.department));
    expect(await seen("tech")).toEqual(["TECHNICAL"]);
    expect(await seen("maid")).toEqual(["HOUSEKEEPING"]);
    expect(await seen("waiter")).not.toContain("TECHNICAL");
    expect(await seen("reception")).toEqual(expect.arrayContaining(["TECHNICAL", "HOUSEKEEPING"]));
  });

  it("refuses a service that receives no requests", async () => {
    await refused(() => newRequest({ department: "FINANCE_AND_ACCOUNTING" }), /ne reçoit pas de demandes/);
  });

  it("frees an employee's open requests and closes their sessions when the account is disabled", async () => {
    const [open, done] = [await newRequest(), await newRequest()];
    await value("update public.reclamations set assigned_staff_id = $1 where id in ($2, $3) returning id", [ids.tech, open, done]);
    await resolve(done);
    await value("insert into auth.sessions (user_id) select user_id from public.staff where id = $1 returning id", [ids.tech]);
    await server(() => value("update public.staff set is_active = false where id = $1 returning id", [ids.tech]));
    expect((await state(open)).assigned).toBeNull();
    expect((await state(done)).assigned).toBe(ids.tech);
    expect(await value("select count(*)::int from auth.sessions")).toBe(0);
  });
});

describe("an intervention made from a réclamation", () => {
  const complaint = (r: number) =>
    value<number>("insert into public.reclamations (room_id, department, category, description) values ($1, 'FOOD_AND_BEVERAGE', 'Breakfast', '') returning id", [r]);

  it("keeps its link, in the same room only", async () => {
    const [here, elsewhere] = [await room(0), await room(1)];
    const from = await complaint(here);
    expect((await state(await newRequest({ room: here, complaint: from }))).complaint).toBe(from);
    await refused(() => newRequest({ room: elsewhere, complaint: from }), /same room/);
  });

  it("loses the link once it leaves maintenance", async () => {
    const here = await room(0);
    const id = await newRequest({ room: here, complaint: await complaint(here) });
    await as("reception", () => value("update public.reclamations set department = 'HOUSEKEEPING', category = 'Towels' where id = $1 returning id", [id]));
    expect((await state(id)).complaint).toBeNull();
  });
});

describe("a room out of service", () => {
  it("takes no arrival", async () => {
    const id = await value<number>("select id from public.rooms where not is_occupied order by id limit 1");
    await as("gm", () => value("update public.rooms set out_of_service_at = now(), out_of_service_reason = 'Fuite' where id = $1 returning id", [id]));
    await refused(() => server(() => value("update public.rooms set is_occupied = true, adult_count = 1 where id = $1 returning id", [id])), /takes no arrival/);
  });

  it("is not put back by a role without the right", async () => {
    const id = await room();
    await refused(() => as("reception", () => value("update public.rooms set out_of_service_at = now(), out_of_service_reason = 'Fuite' where id = $1 returning id", [id])), /out of service/);
    await refused(() => as("maid", () => value("update public.rooms set adult_count = 3 where id = $1 returning id", [id])), /only change a room/);
  });
});
