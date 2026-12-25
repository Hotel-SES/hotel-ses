import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { canCreateGroups, canManageGroup, isBefore, canPickForGroup, conversationKindLabel, groupReactions, isReactionEmoji, nextReaction, conversationTitle, formatBytes, isAllowedAttachment, isViewableImage, lastMessagePreview, pickLimit, ATTACHMENT_MAX_BYTES, IMAGE_PICK_MAX_BYTES, safeFileName, personMatches, servicePicked, servicesOf, toggleService, unreadTotal, canStillEdit, canStillDelete, EDIT_WINDOW_MINUTES, DELETE_WINDOW_MINUTES, snippetParts, meetingDuration, meetingLine } from "./messages";

describe("snippetParts", () => {
  it("cuts a found passage into text and the words found", () => {
    expect(snippetParts("la ⟦chambre⟧ 204 et la ⟦chambre⟧")).toEqual([
      { text: "la ", hit: false },
      { text: "chambre", hit: true },
      { text: " 204 et la ", hit: false },
      { text: "chambre", hit: true },
    ]);
    expect(snippetParts("rien")).toEqual([{ text: "rien", hit: false }]);
    expect(snippetParts("")).toEqual([]);
  });
});

describe("edit and delete windows", () => {
  const sent = { created_at: "2026-12-09T10:00:00Z", deleted_at: null };
  const at = (minutes: number) => Date.parse("2026-12-09T10:00:00Z") + minutes * 60_000;

  it("lets one edit for 15 minutes and delete for an hour, never once deleted", () => {
    expect(canStillEdit(sent, at(15))).toBe(true);
    expect(canStillEdit(sent, at(16))).toBe(false);
    expect(canStillDelete(sent, at(60))).toBe(true);
    expect(canStillDelete(sent, at(61))).toBe(false);
    expect(canStillEdit({ ...sent, deleted_at: "2026-12-09T10:01:00Z" }, at(1))).toBe(false);
  });

  it("are the database's windows", () => {
    // the latest definition of message_guard
    const sql = readFileSync(new URL("../supabase/migrations/20261209140000_message_history_where.sql", import.meta.url), "utf8");
    expect(sql).toContain(`old.created_at + interval '${EDIT_WINDOW_MINUTES} minutes'`);
    expect(sql).toContain(`old.created_at + interval '${DELETE_WINDOW_MINUTES} minutes'`);
  });
});

describe("conversations", () => {
  it("names a direct conversation after the other person, the others by their name", () => {
    expect(conversationTitle({ kind: "direct", name: null, other_name: "Nour Sassi" })).toBe("Nour Sassi");
    expect(conversationTitle({ kind: "group", name: "Projet", other_name: null })).toBe("Projet");
    expect(conversationTitle({ kind: "direct", name: null, other_name: null })).toBe("Ancien collaborateur");
  });

  it("says what kind it is", () => {
    const base = { department: null, member_count: 3 };
    expect(conversationKindLabel({ ...base, kind: "direct" })).toBe("Message direct");
    expect(conversationKindLabel({ ...base, kind: "group" })).toBe("Groupe · 3 membres");
    expect(conversationKindLabel({ ...base, kind: "group", member_count: 1 })).toBe("Groupe · 1 membre");
    expect(conversationKindLabel({ ...base, kind: "group", department: "HOUSEKEEPING" })).toBe("Groupe du service Gouvernance · 3 membres");
  });

  it("lets direction, HR and the admin manage every group, a chef only their service's, with its people", () => {
    const all = { all: true, department: null };
    const chef = { all: false, department: "HOUSEKEEPING" };
    const none = { all: false, department: null };
    expect([all, chef, none].map(canCreateGroups)).toEqual([true, true, false]);
    expect(canManageGroup(all, null)).toBe(true);
    expect(canManageGroup(chef, "HOUSEKEEPING")).toBe(true);
    expect(canManageGroup(chef, "TECHNICAL")).toBe(false);
    expect(canManageGroup(chef, null)).toBe(false);
    expect(canManageGroup(none, "HOUSEKEEPING")).toBe(false);
    expect(canPickForGroup(all, "HOUSEKEEPING", { department: "MANAGEMENT" })).toBe(true);
    expect(canPickForGroup(chef, "HOUSEKEEPING", { department: "HOUSEKEEPING" })).toBe(true);
    expect(canPickForGroup(chef, "HOUSEKEEPING", { department: "MANAGEMENT" })).toBe(false);
    // guests of an automatic group, by the chef of that service only
    expect(canPickForGroup(chef, "HOUSEKEEPING", { department: "MANAGEMENT" }, "service")).toBe(true);
    expect(canPickForGroup(chef, "TECHNICAL", { department: "MANAGEMENT" }, "service")).toBe(false);
    expect(canPickForGroup(chef, null, { department: "HOUSEKEEPING" }, "chefs")).toBe(false);
  });

  it("previews the last message with who said it", () => {
    const last = { last_body: "Bonjour", last_sender: "Nour Sassi", last_deleted: false, last_voice: false };
    expect(lastMessagePreview({ kind: "direct", ...last }, "Ahmed Dridi")).toBe("Bonjour");
    expect(lastMessagePreview({ kind: "group", ...last }, "Ahmed Dridi")).toBe("Nour : Bonjour");
    expect(lastMessagePreview({ kind: "group", ...last }, "Nour Sassi")).toBe("Vous : Bonjour");
    expect(lastMessagePreview({ kind: "direct", last_body: "", last_sender: "Nour Sassi", last_deleted: false, last_voice: false }, "x")).toBe("Pièce jointe");
    expect(lastMessagePreview({ kind: "direct", last_body: "", last_sender: "Nour Sassi", last_deleted: false, last_voice: true }, "x")).toBe("Message vocal");
    expect(lastMessagePreview({ kind: "direct", last_body: "", last_sender: "Nour Sassi", last_deleted: true, last_voice: false }, "x")).toBe("Message supprimé");
    expect(lastMessagePreview({ kind: "direct", last_body: null, last_sender: null, last_deleted: null, last_voice: null }, "x")).toBe("Aucun message pour l’instant");
  });

  it("counts unread messages without the muted conversations", () => {
    expect(unreadTotal([{ unread: 2, muted: false }, { unread: 5, muted: true }, { unread: 1, muted: false }])).toBe(3);
  });
});

describe("attachments", () => {
  it("accepts images, PDFs and office documents, nothing that runs", () => {
    for (const type of ["image/png", "image/jpeg", "image/heic", "application/pdf", "text/plain", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/vnd.ms-excel"]) expect(isAllowedAttachment(type)).toBe(true);
    for (const type of ["image/svg+xml", "text/html", "application/javascript", "application/x-msdownload", "application/zip", ""]) expect(isAllowedAttachment(type)).toBe(false);
  });

  it("lets a heavy picture be chosen (it is shrunk first), not a heavy document", () => {
    expect(pickLimit("image/jpeg")).toBe(IMAGE_PICK_MAX_BYTES);
    expect(pickLimit("image/heic")).toBe(IMAGE_PICK_MAX_BYTES);
    expect(pickLimit("image/gif")).toBe(ATTACHMENT_MAX_BYTES);
    expect(pickLimit("application/pdf")).toBe(ATTACHMENT_MAX_BYTES);
  });

  it("draws in the thread only the images every browser can show", () => {
    for (const type of ["image/png", "image/jpeg", "image/webp", "image/gif"]) expect(isViewableImage(type)).toBe(true);
    // HEIC (iPhone) only Safari draws; svg is not even accepted
    for (const type of ["image/heic", "image/heif", "image/svg+xml", "application/pdf", "image/pngx"]) expect(isViewableImage(type)).toBe(false);
  });

  it("keeps a file name that cannot leave its folder", () => {
    expect(safeFileName("Photo chambre 1204.jpg")).toBe("Photo-chambre-1204.jpg");
    expect(safeFileName("../../etc/passwd")).toBe("passwd");
    expect(safeFileName(["C:", "Users", "x", "Reçu été.pdf"].join(String.fromCharCode(92)))).toBe("Recu-ete.pdf");
    expect(safeFileName("...")).toBe("fichier");
    expect(safeFileName("a".repeat(300) + ".pdf").length).toBeLessThanOrEqual(120);
  });

  it("writes sizes for people", () => {
    expect(formatBytes(512)).toBe("512 o");
    expect(formatBytes(340 * 1024)).toBe("340 ko");
    expect(formatBytes(1.25 * 1024 * 1024)).toBe("1,3 Mo");
  });
});

describe("reactions", () => {
  it("takes one emoji, never text", () => {
    for (const e of ["👍", "❤️", "😂", "🙏", "✅", "⚠️", "👍🏽", "🧑‍🍳"]) expect(isReactionEmoji(e), e).toBe(true);
    for (const e of ["", "a", "ok", "👍 ", "1", "👍a", "😀".repeat(17)]) expect(isReactionEmoji(e), JSON.stringify(e)).toBe(false);
  });

  it("groups them as chips, most given first, mine marked", () => {
    const chips = groupReactions(
      [
        { staff_id: 1, emoji: "😂" },
        { staff_id: 2, emoji: "👍" },
        { staff_id: 3, emoji: "👍" },
        { staff_id: 4, emoji: "❤️" },
      ],
      3
    );
    expect(chips.map((c) => [c.emoji, c.count, c.mine])).toEqual([
      ["👍", 2, true],
      ["😂", 1, false],
      ["❤️", 1, false],
    ]);
    expect(chips[0].staffIds).toEqual([2, 3]);
    expect(groupReactions([], 1)).toEqual([]);
  });

  it("picking my own emoji again takes it back", () => {
    expect(nextReaction(null, "👍")).toBe("👍");
    expect(nextReaction("👍", "❤️")).toBe("❤️");
    expect(nextReaction("👍", "👍")).toBeNull();
  });
});

describe("picking a whole service", () => {
  const people = [
    { id: 1, department: "RECEPTION" },
    { id: 2, department: "TECHNICAL" },
    { id: 3, department: "RECEPTION" },
  ];
  const name = (code: string) => ({ RECEPTION: "Réception", TECHNICAL: "Service technique" })[code] ?? code;

  it("groups people by service, sorted by service name", () => {
    expect(servicesOf(people, name)).toEqual([
      { department: "RECEPTION", ids: [1, 3] },
      { department: "TECHNICAL", ids: [2] },
    ]);
  });

  it("says whether a service is picked", () => {
    expect(servicePicked([], [1, 3])).toBe("none");
    expect(servicePicked([1], [1, 3])).toBe("some");
    expect(servicePicked([3, 1, 2], [1, 3])).toBe("all");
  });

  it("adds the missing people, or takes the whole service back out", () => {
    expect(toggleService([2, 1], [1, 3])).toEqual([2, 1, 3]);
    expect(toggleService([2, 1, 3], [1, 3])).toEqual([2]);
  });
});

describe("finding a person in a picker", () => {
  const ahmed = { full_name: "Ahmed Dridi", department: "RECEPTION", role: "RECEPTIONIST" };
  const name = (code: string) => (code === "RECEPTION" ? "Réception" : code);
  const job = (code: string) => (code === "RECEPTIONIST" ? "Réceptionniste" : code);

  it("matches the name, the job or the service, accents ignored", () => {
    expect(personMatches(ahmed, "", name, job)).toBe(true);
    expect(personMatches(ahmed, "dridi", name, job)).toBe(true);
    expect(personMatches(ahmed, "reception ahmed", name, job)).toBe(true);
    expect(personMatches(ahmed, "gouvernance", name, job)).toBe(false);
  });
});

describe("isBefore", () => {
  const at = (created_at: string, id: number) => ({ created_at, id });
  it("orders by time, then by id at the same instant", () => {
    expect(isBefore(at("2026-12-09T10:00:00.000001+00:00", 9), at("2026-12-09T10:00:01+00:00", 1))).toBe(true);
    expect(isBefore(at("2026-12-09T10:00:00Z", 1), at("2026-12-09T10:00:00Z", 2))).toBe(true);
    expect(isBefore(at("2026-12-09T10:00:00Z", 2), at("2026-12-09T10:00:00Z", 2))).toBe(false);
    expect(isBefore(at("2026-12-09T11:00:00+01:00", 1), at("2026-12-09T10:00:00.5Z", 1))).toBe(true);
  });
});

describe("meetings", () => {
  const at = (s: number) => new Date(Date.UTC(2026, 11, 10, 9, 0, s)).toISOString();
  it("says how long a meeting lasted", () => {
    expect(meetingDuration(at(0), at(45))).toBe("45 s");
    expect(meetingDuration(at(0), at(12 * 60 + 10))).toBe("12 min");
    expect(meetingDuration(at(0), at(65 * 60))).toBe("1 h 05");
  });
  it("sums a meeting up, going on or over", () => {
    expect(meetingLine({ id: 1, started_at: at(0), ended_at: null, people: [7] }, 7, true)).toEqual({ label: "Réunion en cours", details: "", missed: false });
    expect(meetingLine({ id: 1, started_at: at(0), ended_at: at(32 * 60), people: [7, 8, 9, 10] }, 7, false)).toEqual({ label: "Réunion", details: "32 min · 4 personnes", missed: false });
    expect(meetingLine({ id: 1, started_at: at(0), ended_at: at(90), people: [7] }, 7, false).label).toBe("Réunion manquée");
    expect(meetingLine({ id: 1, started_at: at(0), ended_at: at(90), people: [] }, 7, true).label).toBe("Réunion sans réponse");
    expect(meetingLine({ id: 1, started_at: at(0), ended_at: at(25), people: [8] }, 7, true).details).toBe("25 s · 1 personne");
  });
  it("previews a meeting line in the list", () => {
    expect(lastMessagePreview({ kind: "group", last_body: "", last_sender: "Nour Sassi", last_deleted: false, last_voice: false, last_meeting: true }, "x")).toBe("Nour : Réunion");
  });
});
