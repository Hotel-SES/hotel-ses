import { beforeEach, describe, expect, it } from "vitest";
import { useDatabase, type Person } from "./database";

const { as, ids, refused, rows, signedOut, value } = useDatabase();

const DENIED = /row-level security|permission denied/;
let room: number;
let other: number;

const ask = (who: Person = "reception", { type = "decoration-florale", at = room, author = ids[who], note = "Roses rouges" } = {}) =>
  as(who, () =>
    value<number>("insert into public.guest_services (room_id, type, guest_level, note, due_at, created_by_staff_id) values ($1, $2, 'TOP_VIP', $3, now() + interval '3 hours', $4) returning id", [at, type, note, author])
  );
const photo = (who: Person, id: number) =>
  as(who, () =>
    value<number>("insert into public.guest_service_photos (service_id, path, mime_type, size_bytes, created_by_staff_id) values ($1::bigint, 'service-' || $1::bigint || '/' || gen_random_uuid() || '.jpg', 'image/jpeg', 10, $2) returning id", [id, ids[who]])
  );
const close = (who: Person, id: number, done = true, note: string | null = null) => as(who, () => value<string>("select public.close_guest_service($1, $2, $3)", [id, done, note]));
const service = async (id: number) => (await rows("select status, room_id, done_note, closed_by_staff_id from public.guest_services where id = $1", [id]))[0];

beforeEach(async () => {
  [room, other] = (await rows<{ id: number }>("select id from public.rooms where not is_occupied and out_of_service_at is null order by id limit 2")).map((r) => r.id);
});

describe("a guest service", () => {
  it("is asked for by reception under its own name, with a type on the list", async () => {
    await ask();
    for (const who of ["houseChef", "gm", "tech", "waiter"] as const) await refused(() => ask(who), DENIED);
    await refused(() => ask("reception", { author: ids.gm }), DENIED);
    await refused(() => ask("reception", { type: "inconnu" }), /n’existe pas/);
    await refused(() => ask("reception", { note: " " }), /note_check/);
    await value("update public.list_items set archived_at = now() where list = 'guest_service' and code = 'gateau' returning id");
    await refused(() => ask("reception", { type: "gateau" }), /archivé/);
  });

  it("is seen by reception, housekeeping, management and the admin alone", async () => {
    await ask();
    const seen = (who: Person) => as(who, () => rows("select id from public.guest_services"));
    for (const who of ["reception", "houseChef", "maid", "gm", "admin"] as const) expect([who, (await seen(who)).length]).toEqual([who, 1]);
    for (const who of ["tech", "waiter", "rh", "marketing"] as const) expect([who, (await seen(who)).length]).toEqual([who, 0]);
    await refused(() => signedOut(() => rows("select id from public.guest_services")), DENIED);
  });

  it("is ready only with a photo, sent by housekeeping", async () => {
    const id = await ask();
    expect(await close("houseChef", id)).toBe("no_photo");
    await refused(() => photo("reception", id), DENIED);
    await photo("houseChef", id);
    await refused(() => close("reception", id), /may not close/);
    expect(await close("houseChef", id, true, " Au frais ")).toBe("ok");
    expect(await service(id)).toMatchObject({ status: "DONE", done_note: "Au frais", closed_by_staff_id: ids.houseChef });
    expect(await close("houseChef", id)).toBe("done");
    expect(await as("gm", () => rows("select id from public.guest_service_photos"))).toHaveLength(1);
  });

  it("keeps its photo and its words once ready, until it is reopened", async () => {
    const id = await ask();
    await photo("houseChef", id);
    await close("houseChef", id);
    const erase = () => as("houseChef", () => rows("delete from public.guest_service_photos where service_id = $1 returning id", [id]));
    const change = () => as("reception", () => rows("update public.guest_services set note = 'Autre chose' where id = $1 returning id", [id]));
    expect([await erase(), await change()]).toEqual([[], []]);
    await refused(() => photo("houseChef", id), DENIED);
    await refused(() => as("gm", () => value("select public.reopen_guest_service($1)", [id])), /may not reopen/);
    expect(await as("reception", () => value("select public.reopen_guest_service($1)", [id]))).toBe(true);
    expect([(await change()).length, (await erase()).length]).toEqual([1, 1]);
  });

  it("is cancelled by reception, never by a direct change of status", async () => {
    const id = await ask();
    await refused(() => close("houseChef", id, false), /may not close/);
    await refused(() => as("reception", () => rows("update public.guest_services set status = 'DONE'")), /permission denied/);
    expect(await close("reception", id, false)).toBe("ok");
    expect(await close("houseChef", id)).toBe("cancelled");
  });

  it("holds six photos at most", async () => {
    const id = await ask();
    for (let n = 0; n < 6; n++) await photo("maid", id);
    await refused(() => photo("maid", id), /Six photos/);
  });
});

describe("a guest moved to another room", () => {
  const arrive = () => as("reception", () => value("update public.rooms set is_occupied = true where id = $1 returning id", [room]));
  const move = () => as("reception", () => value("select public.move_guests($1, $2, 'Bruit', true)", [room, other]));

  it("takes along the services still to prepare, asked before or after the arrival", async () => {
    const before = await ask();
    await arrive();
    const after = await ask();
    const ready = await ask();
    await photo("maid", ready);
    await close("maid", ready);
    expect(await move()).toBe("done");
    expect(await Promise.all([before, after, ready].map(async (id) => (await service(id)).room_id))).toEqual([other, other, room]);
  });
});
