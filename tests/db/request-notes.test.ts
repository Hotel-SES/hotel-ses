import { beforeEach, describe, expect, it } from "vitest";
import { useDatabase, type Person } from "./database";

const { as, ids, refused, rows, signedOut, value } = useDatabase();

let cleaning: number;
let repair: number;

const request = (department: string) =>
  value<number>("insert into public.reclamations (room_id, department, category, description, priority) values ((select id from public.rooms order by id limit 1), $1, 'X', '', 'STANDARD') returning id", [department]);
const write = (who: Person, id = cleaning, body = "Prendre le produit anti-fourmis", author: number = ids[who]) =>
  as(who, () => value<number>("insert into public.request_notes (reclamation_id, body, created_by_staff_id) values ($1, $2, $3) returning id", [id, body, author]));
const DENIED = /row-level security|permission denied/;

beforeEach(async () => {
  cleaning = await request("HOUSEKEEPING");
  repair = await request("TECHNICAL");
});

describe("notes on a request", () => {
  it("are written by the head of its service, several per request, and read by the team", async () => {
    await write("houseChef");
    await write("houseChef", cleaning, "Le client revient à 15 h");
    expect(await as("maid", () => rows("select body, edited_at from public.request_notes order by id"))).toEqual([
      { body: "Prendre le produit anti-fourmis", edited_at: null },
      { body: "Le client revient à 15 h", edited_at: null },
    ]);
  });

  it("are refused from the team, from another service's head, and under another name", async () => {
    await refused(() => write("maid"), DENIED);
    await refused(() => write("techChef"), DENIED);
    await refused(() => write("houseChef", repair), DENIED);
    await refused(() => write("houseChef", cleaning, "Note", ids.maid), DENIED);
    await refused(() => signedOut(() => rows("select id from public.request_notes")), DENIED);
  });

  it("can be changed and removed by the head of the service only", async () => {
    const id = await write("houseChef");
    const change = (who: Person, body: string) => as(who, () => rows("update public.request_notes set body = $2 where id = $1 returning id", [id, body]));
    expect(await change("maid", "Autre")).toEqual([]);
    expect(await change("houseChef", "Deux produits")).toEqual([{ id }]);
    expect(await rows("select body, edited_at is not null as edited from public.request_notes")).toEqual([{ body: "Deux produits", edited: true }]);
    expect(await as("maid", () => rows("delete from public.request_notes where id = $1 returning id", [id]))).toEqual([]);
    expect(await as("houseChef", () => rows("delete from public.request_notes where id = $1 returning id", [id]))).toEqual([{ id }]);
  });
});

describe("photos of a request", () => {
  const photo = (who: Person, kind: string) =>
    as(who, () =>
      value("insert into public.reclamation_photos (reclamation_id, path, mime_type, size_bytes, created_by_staff_id, kind) values ($1::bigint, $1::bigint || '/' || gen_random_uuid() || '.jpg', 'image/jpeg', 10, $2, $3) returning kind", [cleaning, ids[who], kind]),
    );

  it("show the problem or prove the work, nothing else", async () => {
    expect(await photo("maid", "problem")).toBe("problem");
    expect(await photo("maid", "proof")).toBe("proof");
    await refused(() => photo("maid", "other"), /kind_check/);
  });
});
