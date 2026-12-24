import { describe, expect, it } from "vitest";
import { findMentions, mentionMatches, mentionQuery, splitMentions } from "./mentions";

const people = [
  { id: 1, full_name: "Ali Ben" },
  { id: 2, full_name: "Ali Ben Salah" },
  { id: 3, full_name: "Élodie Saïd" },
];

describe("tags in a message", () => {
  it("finds the members named after an @, the longest name first", () => {
    expect(findMentions("@Ali Ben Salah, vois ça avec @Élodie Saïd.", people)).toEqual({ ids: [2, 3], everyone: false });
    expect(findMentions("@Ali Ben merci", people).ids).toEqual([1]);
  });
  it("finds « @tous », not a longer word", () => {
    expect(findMentions("Réunion @tous !", people).everyone).toBe(true);
    expect(findMentions("@toussaint", people).everyone).toBe(false);
  });
  it("leaves addresses, unknown names and names cut in a word", () => {
    expect(findMentions("ali@Ali Ben @Sami @Ali Benoît", people)).toEqual({ ids: [], everyone: false });
  });
  it("cuts the text without losing any of it", () => {
    const text = "Bonjour @Ali Ben, @Élodie Saïd\nmerci";
    const parts = splitMentions(text, people.map((p) => p.full_name));
    expect(parts.map((p) => p.text).join("")).toBe(text);
    expect(parts.flatMap((p) => p.name ?? [])).toEqual(["Ali Ben", "Élodie Saïd"]);
  });
});

describe("typing a tag", () => {
  it("reads what follows the @ up to the cursor", () => {
    expect(mentionQuery("Merci @el", 9)).toEqual({ start: 6, query: "el" });
    expect(mentionQuery("@", 1)).toEqual({ start: 0, query: "" });
    expect(mentionQuery("a@el", 4)).toBeNull();
    expect(mentionQuery("@ el", 4)).toBeNull();
    expect(mentionQuery("Merci", 5)).toBeNull();
    expect(mentionQuery("@el", 0)).toBeNull();
  });
  it("matches the start of a name or of one of its words, accents ignored, until the name is complete", () => {
    expect(mentionMatches("Élodie Saïd", "")).toBe(true);
    expect(mentionMatches("Élodie Saïd", "elo")).toBe(true);
    expect(mentionMatches("Élodie Saïd", "said")).toBe(true);
    expect(mentionMatches("Élodie Saïd", "elodie s")).toBe(true);
    expect(mentionMatches("Élodie Saïd", "die")).toBe(false);
    expect(mentionMatches("Élodie Saïd", "Élodie Saïd ")).toBe(false);
  });
});
