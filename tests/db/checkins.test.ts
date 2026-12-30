import { beforeEach, describe, expect, it } from "vitest";
import { KEPT_MONTHS, WAITING_DAYS } from "@/lib/checkin";
import { useDatabase, type Person } from "./database";

const { as, ids, refused, rows, server, signedOut, value } = useDatabase();

const CODE = "abcdefghij0123456789";
const SIGNATURE = "M10 10L50 60L90 20";
const person = (more: object = {}) => ({ last_name: "Müller", first_name: "Anna", birth_date: "1985-04-02", nationality: "DE", document_type: "PASSPORT", document_number: "C01X00T47", phone: null, home_address: "Berlin", departure_date: "2027-01-06", child_count: 1, ...more });
const paul = person({ first_name: "Paul", document_number: "C01X00T48", child_count: 0 });

const submit = (people: object[] = [person()], { code = CODE, signature = SIGNATURE as string | null } = {}) =>
  server(() => value<{ state: string; code?: string }>("select public.submit_guest_checkin($1, $2, 'de', $3, 1)", [code, JSON.stringify(people), signature]));
const waiting = async () => (await rows<{ id: number }>("select id from public.guest_checkins where status = 'WAITING' order by id")).map((r) => r.id);
const checkIn = (guests: number[], room: number, join = false, who: Person = "reception") => as(who, () => value<string>("select public.check_in_guests($1, $2, $3)", [guests, room, join]));
let room: number;

beforeEach(async () => {
  await value("update public.hotels set checkin_code = $1 returning id", [CODE]);
  room = await value<number>("select id from public.rooms where not is_occupied and out_of_service_at is null order by id limit 1");
});

describe("the public form", () => {
  it("keeps a party together under one short code", async () => {
    const res = await submit([person(), paul]);
    expect(res).toEqual({ state: "received", code: expect.stringMatching(/^[A-Z2-9]{4}$/) });
    const saved = await rows("select party_id, is_lead, code, status, source, signature from public.guest_checkins order by id");
    expect(saved).toHaveLength(2);
    expect(new Set(saved.map((s) => s.party_id)).size).toBe(1);
    expect(saved.map((s) => [s.is_lead, s.code, s.status, s.source, s.signature])).toEqual([
      [true, res.code, "WAITING", "guest", SIGNATURE],
      [false, res.code, "WAITING", "guest", null],
    ]);
  });

  it("takes nothing once closed, or with an old QR code", async () => {
    expect(await submit([person()], { code: "zzzzzzzzzz0123456789" })).toEqual({ state: "closed" });
    await value("update public.hotels set checkin_code = null returning id");
    expect(await submit()).toEqual({ state: "closed" });
    expect(await waiting()).toEqual([]);
  });

  it("is reached through the server alone", async () => {
    const call = () => value("select public.submit_guest_checkin($1, '[]', 'de', null, 1)", [CODE]);
    await refused(() => signedOut(call), /permission denied/);
    await refused(() => as("reception", call), /permission denied/);
    await refused(() => signedOut(() => rows("select checkin_code from public.hotels")), /permission denied/);
    await refused(() => signedOut(() => rows("select id from public.guest_checkins")), /permission denied/);
  });

  it("needs a signature, drawn and not made of anything else", async () => {
    await refused(() => submit([person()], { signature: null }), /guest_checkins_online_signed/);
    await refused(() => submit([person()], { signature: 'M1 1L2 2"/><script>' }), /check constraint/);
  });

  it("stops a flood", async () => {
    for (let i = 0; i < 60; i++) expect((await submit()).state).toBe("received");
    expect(await submit()).toEqual({ state: "busy" });
  });

  it("takes 20 parties in 10 minutes from one connection, without holding back the others", async () => {
    const from = (sender: string) => server(() => value<{ state: string }>("select public.submit_guest_checkin($1, $2, 'de', $3, 1, $4)", [CODE, JSON.stringify([person()]), SIGNATURE, sender.repeat(64)]));
    for (let i = 0; i < 20; i++) expect((await from("a")).state).toBe("received");
    expect(await from("a")).toEqual({ state: "busy" });
    expect((await from("b")).state).toBe("received");
    await rows("update public.guest_checkin_senders set sent_at = now() - interval '11 minutes'");
    expect((await from("a")).state).toBe("received");
    expect(await value("select count(*)::int from public.guest_checkin_senders")).toBe(1);
  });

  it("stays open until 2,000 parties wait", async () => {
    await submit();
    const copy = (n: number) =>
      rows(
        `insert into public.guest_checkins (code, last_name, first_name, birth_date, nationality, document_type, document_number, home_address, signature, consent_version, created_at)
         select 'AAAA', 'A', 'B', '1990-01-01', 'TN', 'PASSPORT', 'X1234', 'Tunis', $1, 1, now() - interval '1 hour' from generate_series(1, $2::int)`,
        [SIGNATURE, n]
      );
    await copy(1998);
    expect((await submit()).state).toBe("received");
    expect(await submit()).toEqual({ state: "busy" });
  });

  it("changes nothing about the rooms", async () => {
    const before = await rows("select id, is_occupied from public.rooms order by id");
    await submit();
    expect(await rows("select id, is_occupied from public.rooms order by id")).toEqual(before);
  });
});

describe("guest forms", () => {
  it("are seen by reception and the admin alone", async () => {
    await submit();
    const seen = (who: Person) => as(who, () => rows("select id from public.guest_checkins"));
    for (const who of ["reception", "admin"] as const) expect(await seen(who)).toHaveLength(1);
    for (const who of ["gm", "rh", "it", "houseChef", "maid", "tech", "marketing", "waiter"] as const) expect([who, await seen(who)]).toEqual([who, []]);
  });

  it("are corrected by reception, never their signature, code or status", async () => {
    await submit();
    await as("reception", () => value("update public.guest_checkins set last_name = 'Mueller' returning id"));
    expect(await value("select last_name from public.guest_checkins")).toBe("Mueller");
    for (const change of ["signature = null", "code = 'AAAA'", "status = 'CHECKED_IN'", "source = 'reception'"]) await refused(() => as("reception", () => value(`update public.guest_checkins set ${change} returning id`)), /permission denied/);
    await refused(() => as("reception", () => rows("delete from public.guest_checkins")), /permission denied/);
  });

  it("are typed in at reception for a guest without a phone", async () => {
    const add = () => value<number>("insert into public.guest_checkins (source, last_name, first_name, birth_date, nationality, document_type, document_number) values ('reception', 'Trabelsi', 'Ali', '1970-01-01', 'TN', 'ID_CARD', '01234567') returning id");
    const id = await as("reception", add);
    expect(await checkIn([id], room)).toBe("done");
    await refused(() => as("gm", add), /row-level security/);
  });
});

describe("checking in", () => {
  it("occupies the room, counts the party and opens one stay", async () => {
    await submit([person(), paul]);
    expect(await checkIn(await waiting(), room)).toBe("done");
    expect(await rows("select is_occupied, adult_count, child_count from public.rooms where id = $1", [room])).toEqual([{ is_occupied: true, adult_count: 2, child_count: 1 }]);
    const stays = await rows<{ id: number; first_name: string | null }>("select id, first_name from public.residents where room_id = $1 and status = 'ACTIVE'", [room]);
    expect(stays).toHaveLength(1);
    expect(stays[0].first_name).toBeNull();
    expect(await rows("select distinct resident_id, room_id, checked_in_by_staff_id from public.guest_checkins")).toEqual([{ resident_id: stays[0].id, room_id: room, checked_in_by_staff_id: ids.reception }]);
  });

  it("joins a stay only when told to", async () => {
    await submit();
    await checkIn(await waiting(), room);
    await submit([paul]);
    const later = await waiting();
    expect(await checkIn(later, room)).toBe("room_changed");
    expect(await checkIn(later, room, true)).toBe("done");
    expect(await value("select adult_count from public.rooms where id = $1", [room])).toBe(2);
    expect(await value("select count(*)::int from public.residents where room_id = $1 and status = 'ACTIVE'", [room])).toBe(1);
  });

  it("happens once per form, and never in a room out of service", async () => {
    await submit();
    const guests = await waiting();
    await value("update public.rooms set out_of_service_at = now(), out_of_service_reason = 'Fuite' where id = $1 returning id", [room]);
    expect(await checkIn(guests, room)).toBe("room_out");
    await value("update public.rooms set out_of_service_at = null, out_of_service_reason = null where id = $1 returning id", [room]);
    expect(await checkIn(guests, room)).toBe("done");
    const other = await value<number>("select id from public.rooms where not is_occupied and out_of_service_at is null order by id limit 1");
    expect(await checkIn(guests, other)).toBe("guests_changed");
    expect(await value("select is_occupied from public.rooms where id = $1", [other])).toBe(false);
  });

  it("is refused to every other role", async () => {
    await submit();
    const guests = await waiting();
    for (const who of ["gm", "rh", "maid", "waiter"] as const) await refused(() => checkIn(guests, room, false, who), /may not check guests in/);
    await refused(() => as("gm", () => value("select public.set_guest_checkin_dismissed($1, true)", [guests])), /may not dismiss/);
  });

  it("can dismiss a form and bring it back, not one already checked in", async () => {
    await submit();
    const guests = await waiting();
    const dismiss = (on: boolean) => as("reception", () => value<number>("select public.set_guest_checkin_dismissed($1, $2)", [guests, on]));
    expect(await dismiss(true)).toBe(1);
    expect(await checkIn(guests, room)).toBe("guests_changed");
    expect(await dismiss(false)).toBe(1);
    await checkIn(guests, room);
    expect(await dismiss(true)).toBe(0);
  });
});

describe("erasing guest forms", () => {
  const purge = () => rows("select public.purge_guest_checkins()");
  const count = () => value<number>("select count(*)::int from public.guest_checkins");

  it("follows the time the privacy notice gives for a form never confirmed", async () => {
    await submit();
    await purge();
    expect(await count()).toBe(1);
    await value("update public.guest_checkins set created_at = now() - make_interval(days => $1, hours => 1) returning id", [WAITING_DAYS]);
    await purge();
    expect(await count()).toBe(0);
  });

  it("counts from the departure, and never touches a guest still here", async () => {
    await submit();
    await checkIn(await waiting(), room);
    await value("update public.guest_checkins set checked_in_at = now() - interval '2 years' returning id");
    await purge();
    expect(await count()).toBe(1);
    await value("update public.rooms set is_occupied = false where id = $1 returning id", [room]);
    await purge();
    expect(await count()).toBe(1);
    await value("update public.residents set check_out_date = now() - make_interval(months => $1, days => 1) where room_id = $2 returning id", [KEPT_MONTHS, room]);
    await purge();
    expect(await count()).toBe(0);
  });
});
