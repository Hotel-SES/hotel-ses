import { describe, expect, it } from "vitest";
import { expandOccurrences, rappelAt, type Recurrence } from "@/lib/events";
import { useDatabase, type Person } from "./database";

const { as, ids, refused, rows, value } = useDatabase();

interface Event {
  layer?: string;
  department?: string | null;
  title?: string;
  inMinutes?: number;
  recurrence?: Recurrence | null;
  people?: number[];
  rappels?: number[];
  id?: number | null;
  seen?: object | null;
}

const save = (person: Person, { layer = "service", department = "TECHNICAL", title = "Contrôle", inMinutes = 600, recurrence = null, people = [], rappels = [], id = null, seen = null }: Event = {}) =>
  as(person, () =>
    value<number>(
      `select event_id from public.calendar_event_save($1, $2, $3, $4, null, date_trunc('minute', now()) + make_interval(mins => $5), date_trunc('minute', now()) + make_interval(mins => $5 + 60), false, $6, $7, $8, null, null, 'series', null, '{}', $9)`,
      [id, layer, department, title, inMinutes, recurrence, people, rappels, seen],
    ),
  );

const shown = (id: number) =>
  value<object>(
    `select jsonb_build_object('layer', layer, 'department', department, 'title', title, 'note', note, 'starts_at', starts_at, 'ends_at', ends_at, 'all_day', all_day,
       'recurrence', recurrence, 'status', status, 'channel', channel, 'departments', '[]'::jsonb,
       'people', coalesce((select jsonb_agg(staff_id) from public.calendar_event_people where event_id = e.id), '[]'::jsonb),
       'rappels', coalesce((select jsonb_agg(minutes_before) from public.calendar_event_rappels where event_id = e.id), '[]'::jsonb))
     from public.calendar_events e where id = $1`,
    [id],
  );

describe("an event", () => {
  it("is not overwritten or deleted from an old screen", async () => {
    const id = await save("techChef");
    const old = await shown(id);
    expect(await save("techChef", { id, title: "Premier", seen: old })).toBe(id);
    expect(await save("gm", { id, title: "Second", seen: old })).toBeUndefined();
    expect(await as("gm", () => value("select public.calendar_event_delete($1, $2)", [id, old]))).toBe(false);
    expect(await value("select title from public.calendar_events where id = $1", [id])).toBe("Premier");
    await refused(() => save("techChef", { id, title: "Sans écran" }), /rechargez la page/);
  });

  it("is added by the direction, or by a chef on their own service", async () => {
    await refused(() => save("tech"), /row-level security/);
    await refused(() => save("techChef", { department: "HOUSEKEEPING" }), /row-level security/);
    await refused(() => save("techChef", { layer: "hotel", department: null }), /row-level security/);
    expect(await save("gm", { layer: "hotel", department: null })).toBeTruthy();
  });

  it("is seen by its service and the people invited", async () => {
    const id = await save("techChef", { people: [ids.maid] });
    const sees = (person: Person) => as(person, async () => (await rows("select 1 from public.calendar_events where id = $1", [id])).length === 1);
    expect([await sees("tech"), await sees("maid"), await sees("waiter")]).toEqual([true, true, false]);
  });
});

describe("a rappel", () => {
  const send = () => value<number>("select public.send_due_event_rappels()");
  const received = () => rows<{ staff_id: number }>("select staff_id from public.notifications where kind = 'event.soon'");
  const planned = async (inMinutes: number, setMinutesAgo: number) => {
    const id = await save("techChef", { inMinutes, people: [ids.tech], rappels: [30] });
    await value("update public.calendar_event_rappels set created_at = now() - make_interval(mins => $2) where event_id = $1 returning event_id", [id, setMinutesAgo]);
  };

  it("is sent once", async () => {
    await planned(29, 600);
    expect(await send()).toBe(1);
    expect(await send()).toBe(0);
    expect(await received()).toEqual([{ staff_id: ids.tech }]);
  });

  it("is still sent after a missed run, until the event has started", async () => {
    await planned(5, 600);
    expect(await send()).toBe(1);
  });

  it("is not sent long after the start, nor when its moment had passed before it was set", async () => {
    await planned(-16, 600);
    await planned(10, 0);
    expect(await send()).toBe(0);
  });
});

describe("repeats", () => {
  const cases: [string, string, Recurrence][] = [
    ["every other week on three days", "2026-12-30T08:30:00.000Z", { freq: "week", interval: 2, weekdays: [1, 3, 7], count: 9 }],
    ["the 31st, skipping shorter months", "2026-12-31T22:30:00.000Z", { freq: "month", count: 8 }],
    ["29 February", "2028-02-29T10:00:00.000Z", { freq: "year", count: 3 }],
    ["every third day until a date", "2026-12-28T23:30:00.000Z", { freq: "day", interval: 3, until: "2027-02-01" }],
  ];

  it.each(cases)("fall on the same days in the database and in the app: %s", async (_, start, recurrence) => {
    const end = new Date(Date.parse(start) + 5_400_000).toISOString();
    const [from, to] = ["2026-12-01T00:00:00.000Z", "2045-01-01T00:00:00.000Z"];
    const stored = (await rows<{ occurrence_start: Date }>("select occurrence_start from public.calendar_occurrences($1, $2, $3, $4, $5)", [start, end, recurrence, from, to])).map((o) => o.occurrence_start.toISOString());
    expect(stored.length).toBeGreaterThan(2);
    expect(stored).toEqual(expandOccurrences({ starts_at: start, ends_at: end, recurrence }, [], from, to).map((o) => o.start));
  });

  it("send their rappels at the same time in both", async () => {
    for (const [allDay, minutes] of [[true, 0], [true, 1440], [true, 1500], [false, 45]] as const) {
      const start = "2027-03-01T23:00:00.000Z";
      expect((await value<Date>("select public.calendar_rappel_at($1, $2, $3)", [start, allDay, minutes])).getTime()).toBe(rappelAt(start, allDay, minutes));
    }
  });
});

describe("phone notifications", () => {
  it("are handed out once", async () => {
    await value("insert into public.notifications (staff_id, kind, title, link) values ($1, 'reminder', 'Test', '/') returning id", [ids.tech]);
    const first = await rows("select * from public.push_outbox_claim()");
    expect(first).toHaveLength(1);
    expect(await rows("select * from public.push_outbox_claim()")).toEqual([]);
  });
});
