import { describe, expect, it } from "vitest";
import { fold, likePattern, matchesWords } from "./search";

describe("likePattern", () => {
  it("anchors and escapes what was typed", () => {
    expect(likePattern("10", "starts")).toBe("10%");
    expect(likePattern("clim", "contains")).toBe("%clim%");
    expect(likePattern("50%_off\\", "contains")).toBe("%50\\%\\_off\\\\%");
  });
});

describe("matchesWords", () => {
  it("ignores case, accents and word order", () => {
    expect(fold("  Réception  Générale ")).toBe("reception generale");
    expect(matchesWords("Droits d’accès", "acces")).toBe(true);
    expect(matchesWords("Emploi du temps", "temps emploi")).toBe(true);
    expect(matchesWords("Emploi du temps", "emploi chambre")).toBe(false);
    expect(matchesWords("Chambres", "   ")).toBe(false);
  });
});
