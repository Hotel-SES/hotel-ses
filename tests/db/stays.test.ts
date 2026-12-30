import { describe, expect, it } from "vitest";
import { useDatabase } from "./database";

const { as, refused, rows, server, value } = useDatabase();

const freeRoom = () => value<number>("select id from public.rooms where not is_occupied order by id limit 1");
const arrive = (id: number) => value("update public.rooms set is_occupied = true where id = $1 returning id", [id]);
const leave = (id: number) => value("update public.rooms set is_occupied = false, cleaning_status = 'DIRTY' where id = $1 returning id", [id]);
const stays = (id: number) =>
  rows<{ status: string; named: boolean; arrived: boolean; left: boolean }>(
    `select status, coalesce(first_name, last_name, phone_number) is not null as named, check_in_date = now() as arrived, coalesce(check_out_date = now(), false) as left
       from public.residents where room_id = $1 order by id`,
    [id],
  );

describe("a stay", () => {
  it("opens at the arrival and closes at the departure, without a name", async () => {
    const id = await freeRoom();
    await as("reception", () => arrive(id));
    expect(await stays(id)).toEqual([{ status: "ACTIVE", named: false, arrived: true, left: false }]);
    await as("reception", () => leave(id));
    expect(await stays(id)).toEqual([{ status: "CHECKED_OUT", named: false, arrived: true, left: true }]);
    await as("reception", () => arrive(id));
    expect((await stays(id)).map((s) => s.status)).toEqual(["CHECKED_OUT", "ACTIVE"]);
  });

  it("is left alone by any other change to the room", async () => {
    const id = await freeRoom();
    await as("reception", () => arrive(id));
    await as("reception", () => value("update public.rooms set is_occupied = true, adult_count = 2 where id = $1 returning id", [id]));
    await as("maid", () => value("update public.rooms set cleaning_status = 'CLEANING' where id = $1 returning id", [id]));
    expect(await stays(id)).toHaveLength(1);
  });

  it("ends on the real departure, for every guest of the room, whatever was planned", async () => {
    const id = await freeRoom();
    await server(() =>
      value("insert into public.residents (room_id, first_name, last_name, check_in_date, check_out_date) values ($1, 'A', 'B', now() - interval '3 days', now() + interval '2 days'), ($1, 'C', 'D', now() - interval '3 days', now() - interval '1 day') returning id", [id]),
    );
    await as("reception", () => arrive(id));
    expect(await stays(id)).toHaveLength(2);
    await as("reception", () => leave(id));
    expect((await stays(id)).every((s) => s.status === "CHECKED_OUT" && s.left)).toBe(true);
  });

  it("is not written by hand by the front desk", async () => {
    const id = await freeRoom();
    await refused(() => as("reception", () => value("insert into public.residents (room_id) values ($1) returning id", [id])), /row-level security/);
  });
});

it("every occupied room has an open stay, and no free room has one", async () => {
  expect(
    await value<number>(
      "select count(*)::int from public.rooms m where m.is_occupied <> exists (select 1 from public.residents r where r.room_id = m.id and r.status = 'ACTIVE')",
    ),
  ).toBe(0);
});
