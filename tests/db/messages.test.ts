import { describe, expect, it } from "vitest";
import { useDatabase, type Person } from "./database";

const { as, ids, refused, rows, value } = useDatabase();

const automatic = (kind: string, department: string | null = null) => value<number>("select id from public.conversations where automatic = $1 and department is not distinct from $2", [kind, department]);
const team = () => automatic("service", "TECHNICAL");
const send = (person: Person, conversation: number, body = "Bonjour") => as(person, () => value<number>("insert into public.messages (conversation_id, body) values ($1, $2) returning id", [conversation, body]));
const sent = (person: Person, conversation: number, minutesAgo: number) =>
  value<number>("insert into public.messages (conversation_id, body, sender_staff_id, sender_name, created_at) values ($1, 'Avant', $2, '', now() - make_interval(mins => $3)) returning id", [conversation, ids[person], minutesAgo]);
const edit = (person: Person, id: number, body = "Après") => as(person, () => value<number>("update public.messages set body = $2 where id = $1 returning id", [id, body]));
const remove = (person: Person, id: number) => as(person, () => value<number>("update public.messages set deleted_at = now() where id = $1 returning id", [id]));
const members = async (conversation: number) => (await rows<{ staff_id: number }>("select staff_id from public.conversation_members where conversation_id = $1", [conversation])).map((m) => m.staff_id);

describe("a message", () => {
  it("is edited for 15 minutes and deleted for 60", async () => {
    const group = await team();
    expect(await edit("tech", await sent("tech", group, 14))).toBeTruthy();
    const late = await sent("tech", group, 16);
    await refused(() => edit("tech", late), /message_edit_window/);
    expect(await remove("tech", late)).toBe(late);
    const older = await sent("tech", group, 61);
    await refused(() => remove("tech", older), /message_delete_window/);
  });

  it("keeps what it said before, which nobody can change", async () => {
    const id = await sent("tech", await team(), 1);
    await edit("tech", id);
    await remove("tech", id);
    expect(await rows("select kind, body from public.message_revisions where message_id = $1 order by id", [id])).toEqual([{ kind: "edit", body: "Avant" }, { kind: "delete", body: "Après" }]);
    expect(await value("select body from public.messages where id = $1", [id])).toBe("");
    await refused(() => rows("delete from public.message_revisions"), /insert-only/);
    await refused(() => rows("update public.message_revisions set body = 'x'"), /insert-only/);
  });

  it("never comes back once deleted, and takes no reaction", async () => {
    const id = await sent("tech", await team(), 1);
    await remove("tech", id);
    await refused(() => value("update public.messages set deleted_at = null, body = 'Retour' where id = $1 returning id", [id]), /deleted message cannot be changed/);
    await refused(() => as("tech2", () => rows("select public.set_message_reaction($1, '👍')", [id])), /deleted/);
  });

  it("keeps its author, its time and its conversation", async () => {
    const id = await sent("tech", await team(), 5);
    const before = await rows("select sender_staff_id, sender_name, conversation_id, created_at from public.messages where id = $1", [id]);
    await value("update public.messages set sender_staff_id = $2, sender_name = 'Autre', created_at = now(), conversation_id = $3 where id = $1 returning id", [id, ids.gm, await automatic("everyone")]);
    expect(await rows("select sender_staff_id, sender_name, conversation_id, created_at from public.messages where id = $1", [id])).toEqual(before);
  });

  it("is changed by its author alone, and sent in one's own name", async () => {
    const group = await team();
    const id = await sent("tech", group, 1);
    expect(await edit("tech2", id)).toBeUndefined();
    await refused(() => as("tech2", () => value("insert into public.messages (conversation_id, body, sender_staff_id) values ($1, 'x', $2) returning id", [group, ids.tech])), /permission denied/);
  });
});

describe("a tag", () => {
  const tag = (person: Person, conversation: number, people: number[], all = false) =>
    as(person, async () => (await rows<{ mentions: number[]; mentions_all: boolean }>("insert into public.messages (conversation_id, body, mentions, mentions_all) values ($1, '@', $2, $3) returning mentions, mentions_all", [conversation, people, all]))[0]);

  it("reaches members of the group only, never its author", async () => {
    expect((await tag("tech", await team(), [ids.tech, ids.tech2, ids.maid])).mentions.map(Number)).toEqual([ids.tech2]);
  });

  it("reaches everyone only from who manages the group", async () => {
    expect((await tag("tech", await team(), [], true)).mentions_all).toBe(false);
    expect((await tag("techChef", await team(), [], true)).mentions_all).toBe(true);
  });
});

describe("the groups MAHO keeps", () => {
  it("cannot be deleted or left", async () => {
    const group = await team();
    await refused(() => rows("delete from public.conversations where id = $1", [group]), /ne se supprime pas/);
    await refused(() => as("tech", () => rows("select public.leave_conversation($1)", [group])), /d’office/);
    await refused(() => as("techChef", () => rows("select public.remove_conversation_member($1, $2)", [group, ids.tech])), /d’office/);
  });

  it("follow each person's service and account", async () => {
    const [technical, housekeeping] = [await team(), await automatic("service", "HOUSEKEEPING")];
    await value("update public.staff set department = 'HOUSEKEEPING', role = 'housekeeper', app_role = 'housekeeping' where id = $1 returning id", [ids.tech]);
    expect(await members(technical)).not.toContain(ids.tech);
    expect(await members(housekeeping)).toContain(ids.tech);
    await value("update public.staff set is_active = false where id = $1 returning id", [ids.tech]);
    expect(await members(housekeeping)).not.toContain(ids.tech);
  });

  it("let only the direction, HR and the chefs write to « Annonces »", async () => {
    const everyone = await automatic("everyone");
    for (const person of ["gm", "rh", "techChef"] as const) expect(await send(person, everyone)).toBeTruthy();
    await refused(() => send("tech", everyone), /écrivent dans ce groupe/);
  });
});

describe("who reads a conversation", () => {
  const seen = (person: Person, conversation: number) => as(person, () => value<number>("select count(*)::int from public.messages where conversation_id = $1", [conversation]));

  it("its members and, for a group, the admin", async () => {
    const group = await team();
    await send("tech", group);
    expect([await seen("tech2", group), await seen("admin", group), await seen("maid", group), await seen("gm", group)]).toEqual([1, 1, 0, 0]);
    await refused(() => send("maid", group), /row-level security/);
  });

  it("only the two people of a direct one, not even the admin", async () => {
    const direct = await as("tech", () => value<number>("select public.open_direct_conversation($1)", [ids.maid]));
    await send("tech", direct);
    expect([await seen("maid", direct), await seen("admin", direct), await seen("gm", direct)]).toEqual([1, 0, 0]);
  });
});
