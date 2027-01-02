import { beforeEach, describe, expect, it } from "vitest";
import { useDatabase, type Person } from "./database";

const { as, ids, refused, rows, signedOut, value } = useDatabase();

const DENIED = /row-level security|permission denied/;
const TODAY = "(now() at time zone 'Africa/Tunis')::date";
type Saved = { result: string; id: number; version: number; updated_at: string };

let guest: string;
let shower: string;
const content = (more: object = {}) => ({ passes: "4", showers: [], ...more });
const save = (who: Person, { body = content() as object, seen = null as string | null, sign = false, day = TODAY } = {}) =>
  as(who, () => value<Saved>(`select public.save_floor_report(${day}, $1, $2, $3)`, [JSON.stringify(body), seen, sign]));
const seen = (who: Person) => as(who, () => rows<{ status: string; version: number }>("select status, version from public.floor_reports order by version"));
const found = (who: Person = "houseChef", object = "Montre argentée") =>
  as(who, () => value<number>("insert into public.lost_items (object, found_where, left_where, created_by_staff_id) values ($1, 'Chambre 2031', 'Bureau', $2) returning id", [object, ids[who]]));
const cleaning = (number: string) => value<string>("select cleaning_status from public.rooms where room_number = $1", [number]);

beforeEach(async () => {
  [guest, shower] = (await rows<{ room_number: string }>("select room_number from public.rooms where not is_occupied and out_of_service_at is null and cleaning_status = 'CLEAN' order by id limit 2")).map((r) => r.room_number);
});

describe("the floor report", () => {
  it("is a draft for housekeeping alone until it is signed, then reception and management read it", async () => {
    const draft = await save("houseChef");
    expect(draft).toMatchObject({ result: "ok", version: 1 });
    expect([await seen("maid"), await seen("reception"), await seen("gm")]).toEqual([[{ status: "DRAFT", version: 1 }], [], []]);
    expect(await save("houseChef", { seen: draft.updated_at, sign: true })).toMatchObject({ result: "ok", id: draft.id });
    for (const who of ["reception", "gm", "maid", "admin"] as const) expect([who, await seen(who)]).toEqual([who, [{ status: "SIGNED", version: 1 }]]);
    for (const who of ["tech", "waiter", "rh", "marketing"] as const) expect([who, await seen(who)]).toEqual([who, []]);
    expect((await rows("select signed_by_staff_id, signed_name from public.floor_reports"))[0]).toEqual({ signed_by_staff_id: ids.houseChef, signed_name: "houseChef" });
    await refused(() => signedOut(() => rows("select id from public.floor_reports")), DENIED);
  });

  it("is written by housekeeping only, for the current day", async () => {
    for (const who of ["reception", "gm", "tech"] as const) await refused(() => save(who), /may not write/);
    expect(await save("houseChef", { day: `${TODAY} - 1` })).toEqual({ result: "day_over" });
    await refused(() => as("houseChef", () => rows("insert into public.floor_reports (day, version, content) values (now(), 1, '{}')")), DENIED);
  });

  it("never lets one person overwrite what another just saved", async () => {
    const first = await save("houseChef");
    expect(await save("maid")).toEqual({ result: "changed" });
    const second = await save("maid", { seen: first.updated_at });
    expect(second.result).toBe("ok");
    expect(await save("houseChef", { seen: first.updated_at })).toEqual({ result: "changed" });
  });

  it("stays as signed: a correction is a new version, and only a draft can be dropped", async () => {
    await save("houseChef", { sign: true });
    await refused(() => as("houseChef", () => rows("update public.floor_reports set content = '{}'")), DENIED);
    expect(await save("houseChef", { body: content({ passes: "5" }) })).toMatchObject({ result: "ok", version: 2 });
    expect(await seen("reception")).toEqual([{ status: "SIGNED", version: 1 }]);
    expect(await as("houseChef", () => rows("delete from public.floor_reports returning version"))).toEqual([{ version: 2 }]);
    expect(await value("select content ->> 'passes' from public.floor_reports")).toBe("4");
  });
});

describe("a shower lent to a guest", () => {
  const turn = (to: string) => content({ showers: [{ guest, shower, from: "00:00", to }] });
  const due = () => value("update public.shower_turns set ends_at = now() - interval '1 minute' returning 1");

  it("leaves the room to clean once its time is over", async () => {
    await save("houseChef", { body: turn("23:59"), sign: true });
    expect([await value("select public.close_shower_turns()"), await cleaning(shower)]).toEqual([0, "CLEAN"]);
    await due();
    expect([await value("select public.close_shower_turns()"), await cleaning(shower), await cleaning(guest)]).toEqual([1, "DIRTY", "CLEAN"]);
    await value("update public.rooms set cleaning_status = 'CLEAN' where room_number = $1 returning id", [shower]);
    expect([await value("select public.close_shower_turns()"), await cleaning(shower)]).toEqual([0, "CLEAN"]);
  });

  it("does nothing when the time was over before signing, when it was corrected away, or when guests have arrived", async () => {
    await save("houseChef", { body: turn("00:00"), sign: true });
    expect(await value("select count(*)::int from public.shower_turns")).toBe(0);
    await save("houseChef", { body: turn("23:59"), sign: true });
    await save("houseChef", { sign: true });
    expect(await value("select count(*)::int from public.shower_turns")).toBe(0);
    await save("houseChef", { body: turn("23:59"), sign: true });
    await value("update public.rooms set is_occupied = true where room_number = $1 returning id", [shower]);
    await due();
    expect([await value("select public.close_shower_turns()"), await cleaning(shower)]).toEqual([0, "CLEAN"]);
  });

  it("is never closed from an account", async () => {
    await refused(() => as("houseChef", () => value("select public.close_shower_turns()")), /permission denied/);
    await refused(() => as("houseChef", () => rows("select * from public.shower_turns")), /permission denied/);
  });
});

describe("a lost item", () => {
  it("is added by housekeeping and written into the next signed report", async () => {
    await refused(() => found("reception"), DENIED);
    const id = await found();
    await save("houseChef", { body: content({ objects: [{ object: "Faux" }] }), sign: true });
    expect(await value("select content -> 'objects' from public.floor_reports")).toEqual([{ id, object: "Montre argentée", found: "Chambre 2031", left: "Bureau" }]);
    expect(await as("houseChef", () => rows("delete from public.lost_items where id = $1 returning id", [id]))).toEqual([]);
    const later = await found("maid", "Chargeur");
    expect(await as("houseChef", () => rows("delete from public.lost_items where id = $1 returning id", [later]))).toHaveLength(1);
  });

  it("is kept until reception or housekeeping returns it to someone", async () => {
    const id = await found();
    const give = (who: Person, to = " Mme Dupont ") => as(who, () => value("select public.return_lost_item($1, $2)", [id, to]));
    await refused(() => give("gm"), /may not return/);
    await refused(() => give("reception", " "), /returned_to/);
    expect(await give("reception")).toBe(true);
    expect(await give("houseChef")).toBe(false);
    expect((await as("gm", () => rows("select returned_to, returned_by_staff_id from public.lost_items")))[0]).toEqual({ returned_to: "Mme Dupont", returned_by_staff_id: ids.reception });
    expect(await as("houseChef", () => rows("update public.lost_items set object = 'Bague' returning id"))).toEqual([]);
    expect(await as("houseChef", () => value("select public.keep_lost_item($1)", [id]))).toBe(true);
    for (const who of ["tech", "waiter", "rh"] as const) expect(await as(who, () => rows("select id from public.lost_items"))).toEqual([]);
  });

  it("takes a photo from its own folder only", async () => {
    const id = await found();
    const photo = (folder: string) => as("houseChef", () => rows("update public.lost_items set photo_path = $2 || '/' || gen_random_uuid() || '.jpg', photo_type = 'image/jpeg' where id = $1 returning id", [id, folder]));
    await refused(() => photo(`lost-${id + 1}`), /photo_in_item/);
    expect(await photo(`lost-${id}`)).toHaveLength(1);
  });
});

describe("the type of a room", () => {
  it("is changed by the administrator alone", async () => {
    const set = (who: Person, type = "TRIPLE") => as(who, () => rows("update public.rooms set room_type = $1 where room_number = $2 returning id", [type, guest]));
    for (const who of ["reception", "houseChef"] as const) await refused(() => set(who), /may/);
    await refused(() => set("admin", "SUITE"), /rooms_type_known/);
    expect(await set("admin")).toHaveLength(1);
  });
});
