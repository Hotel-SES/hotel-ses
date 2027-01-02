import { beforeEach, describe, expect, it } from "vitest";
import { useDatabase, type Person } from "./database";

const { as, ids, refused, rows, signedOut, value } = useDatabase();

const CAUSE = "La climatisation ne refroidit plus";
let from: number;
let to: number;

const move = ({ who = "reception" as Person, cause = CAUSE, used = true as boolean | null, a = from, b = to } = {}) => as(who, () => value<string>("select public.move_guests($1, $2, $3, $4)", [a, b, cause, used]));
const room = async (id: number) => (await rows("select is_occupied, cleaning_status, adult_count, child_count from public.rooms where id = $1", [id]))[0];
const set = (id: number, change: string) => value(`update public.rooms set ${change} where id = $1 returning id`, [id]);
const open = () => value<number>("select count(*)::int from public.room_moves where closed_at is null");

beforeEach(async () => {
  [from, to] = (await rows<{ id: number }>("select id from public.rooms where not is_occupied and out_of_service_at is null and cleaning_status = 'CLEAN' order by id limit 2")).map((r) => r.id);
  await as("reception", () => set(from, "is_occupied = true, adult_count = 2, child_count = 1"));
});

describe("moving guests to another room", () => {
  it("carries the same stay, its guests and their forms to the new room", async () => {
    const stay = await value<number>("select id from public.residents where room_id = $1 and status = 'ACTIVE'", [from]);
    await value(
      `insert into public.guest_checkins (source, status, last_name, first_name, birth_date, nationality, document_type, document_number, room_id, resident_id, checked_in_at)
       values ('reception', 'CHECKED_IN', 'A', 'B', '1990-01-01', 'TN', 'PASSPORT', 'X1234', $1, $2, now()) returning id`,
      [from, stay]
    );
    expect(await move()).toBe("done");
    expect(await rows("select id, status, check_out_date from public.residents where room_id in ($1, $2)", [from, to])).toEqual([{ id: stay, status: "ACTIVE", check_out_date: null }]);
    expect(await room(to)).toEqual({ is_occupied: true, cleaning_status: "CLEAN", adult_count: 2, child_count: 1 });
    expect(await value("select room_id from public.guest_checkins where resident_id = $1", [stay])).toBe(to);
    expect(await rows("select from_room_id, to_room_id, resident_id, cause, was_used, moved_by_staff_id from public.room_moves")).toEqual([
      { from_room_id: from, to_room_id: to, resident_id: stay, cause: CAUSE, was_used: true, moved_by_staff_id: ids.reception },
    ]);
  });

  it("gives a used room to housekeeping until the next arrival", async () => {
    await move();
    expect(await room(from)).toMatchObject({ is_occupied: false, cleaning_status: "DIRTY" });
    expect(await open()).toBe(1);
    await as("maid", () => set(from, "cleaning_status = 'CLEAN'"));
    expect(await open()).toBe(1);
    await as("reception", () => set(from, "is_occupied = true"));
    expect(await open()).toBe(0);
  });

  it("leaves an unused room as it was, with nothing for housekeeping", async () => {
    await move({ used: false });
    expect(await room(from)).toMatchObject({ is_occupied: false, cleaning_status: "CLEAN" });
    expect(await open()).toBe(0);
    expect(await value("select cause from public.room_moves")).toBe(CAUSE);
  });

  it("needs a cause, and to know whether the room was used", async () => {
    await refused(() => move({ cause: "  " }), /room_moves_cause_check/);
    await refused(() => move({ used: null }), /was_used/);
    expect(await room(from)).toMatchObject({ is_occupied: true });
  });

  it("goes only from an occupied room to a free one in service", async () => {
    expect(await move({ a: to, b: from })).toBe("from_free");
    expect(await move({ b: 0 })).toBe("room_gone");
    expect(await move({ b: from })).toBe("to_occupied");
    await set(to, "out_of_service_at = now(), out_of_service_reason = 'Fuite'");
    expect(await move()).toBe("to_out");
    await set(to, "out_of_service_at = null, out_of_service_reason = null, is_occupied = true");
    expect(await move()).toBe("to_occupied");
    expect(await value("select count(*)::int from public.room_moves")).toBe(0);
  });

  it("can bring the guests back to their first room", async () => {
    await move();
    expect(await move({ a: to, b: from })).toBe("done");
    expect(await rows("select from_room_id from public.room_moves where closed_at is null")).toEqual([{ from_room_id: to }]);
    expect(await value("select count(*)::int from public.residents where room_id = $1 and status = 'ACTIVE'", [from])).toBe(1);
  });

  it("is for reception and the admin alone", async () => {
    for (const who of ["gm", "rh", "houseChef", "maid", "tech", "waiter"] as const) await refused(() => move({ who }), /may not move guests/);
    await refused(() => signedOut(() => value("select public.move_guests($1, $2, $3, true)", [from, to, CAUSE])), /permission denied/);
    expect(await move({ who: "admin" })).toBe("done");
  });
});

it("moves are read by those who see the rooms and by housekeeping, and written by no one directly", async () => {
  await move();
  const seen = (who: Person) => as(who, () => rows("select id from public.room_moves"));
  for (const who of ["reception", "admin", "gm", "rh", "houseChef", "maid"] as const) expect([who, (await seen(who)).length]).toEqual([who, 1]);
  for (const who of ["tech", "marketing", "waiter"] as const) expect([who, (await seen(who)).length]).toEqual([who, 0]);
  await refused(() => as("reception", () => rows("update public.room_moves set cause = 'autre chose'")), /permission denied/);
  await refused(() => as("reception", () => rows("delete from public.room_moves")), /permission denied/);
  await refused(() => signedOut(() => rows("select id from public.room_moves")), /permission denied/);
});
