import { describe, expect, it } from "vitest";
import { OTHER_PROBLEM, codeFor, countProblems, labelProblem, problemCatalog, problemKey, sameProblem, suggestOtherProblems, tidyLabel, type ProblemItem } from "./problems";

const item = (code: string, label: string, department: string | null, position: number, archived = false): ProblemItem => ({
  id: position,
  code,
  label,
  department,
  position,
  archived_at: archived ? "2026-12-04T10:00:00Z" : null,
});

const catalog = problemCatalog([
  item("Lock", "Serrure", "TECHNICAL", 20),
  item("A/C", "Climatisation", "TECHNICAL", 10),
  item("General", "Demande générale", "SECURITY", 900, true),
  item("Noise", "Bruit", "SECURITY", 10),
]);

describe("problem list", () => {
  it("offers a service's items in order, « Autre » last, archived ones left out", () => {
    expect(catalog.options("TECHNICAL").map((o) => o.value)).toEqual(["A/C", "Lock", OTHER_PROBLEM]);
    expect(catalog.options("SECURITY").map((o) => o.value)).toEqual(["Noise", OTHER_PROBLEM]);
    expect(catalog.first("TECHNICAL")).toBe("A/C");
    expect(catalog.first("SPA")).toBe(OTHER_PROBLEM);
  });

  it("keeps an old request's archived problem offered when editing it", () => {
    expect(catalog.options("SECURITY", "General").map((o) => o.value)).toEqual(["Noise", "General", OTHER_PROBLEM]);
    expect(catalog.offered("SECURITY", "General")).toBe(false);
    expect(catalog.offered("SECURITY", OTHER_PROBLEM)).toBe(true);
  });

  it("names a request's problem, « Autre » with its words, archived and unknown codes too", () => {
    expect(catalog.label({ category: "A/C" })).toBe("Climatisation");
    expect(catalog.label({ category: "General" })).toBe("Demande générale");
    expect(catalog.label({ category: OTHER_PROBLEM, other_problem: "Odeur d’humidité" })).toBe("Autre · Odeur d’humidité");
    expect(catalog.label({ category: "Gone" })).toBe("Gone");
  });

  it("tidies and checks labels", () => {
    expect(tidyLabel("  Odeur   d’humidité ")).toBe("Odeur d’humidité");
    expect(labelProblem(" a ")).not.toBeNull();
    expect(labelProblem("x".repeat(61))).not.toBeNull();
    expect(labelProblem("Odeur")).toBeNull();
  });

  it("makes a code from a label, unique, never « Other »", () => {
    expect(codeFor("Odeur d’humidité", new Set())).toBe("odeur-d-humidite");
    expect(codeFor("Odeur d’humidité", new Set(["odeur-d-humidite"]))).toBe("odeur-d-humidite-2");
    expect(codeFor("Other", new Set())).toBe("other-2");
  });
});

describe("problem counts", () => {
  const req = (category: string, other_problem: string | null, department: string, created_at: string) => ({ category, other_problem, department, created_at });

  it("counts each « Autre » name on its own, whatever its case, accents or apostrophe", () => {
    expect(problemKey({ category: OTHER_PROBLEM, other_problem: "Odeur d’humidité" })).toBe(problemKey({ category: OTHER_PROBLEM, other_problem: "  odeur d'HUMIDITE " }));
    expect(problemKey({ category: OTHER_PROBLEM, other_problem: "Odeur de fumée" })).not.toBe(problemKey({ category: OTHER_PROBLEM, other_problem: "Odeur d’humidité" }));
    expect(problemKey({ category: "A/C", other_problem: null })).toBe("A/C");
  });

  it("ranks problems, keeps the latest spelling and the services, most frequent first", () => {
    const counts = countProblems([
      req("A/C", null, "TECHNICAL", "2026-12-01T09:00:00Z"),
      req(OTHER_PROBLEM, "odeur de fumee", "SECURITY", "2026-12-01T10:00:00Z"),
      req(OTHER_PROBLEM, "Odeur de fumée", "SECURITY", "2026-12-03T10:00:00Z"),
      req(OTHER_PROBLEM, "Odeur de fumée ", "HOUSEKEEPING", "2026-12-02T10:00:00Z"),
      req(OTHER_PROBLEM, "Fenêtre bloquée", "TECHNICAL", "2026-12-02T08:00:00Z"),
    ]);
    expect(counts.map((c) => [c.category, c.other_problem, c.count])).toEqual([
      [OTHER_PROBLEM, "Odeur de fumée", 3],
      [OTHER_PROBLEM, "Fenêtre bloquée", 1],
      ["A/C", null, 1],
    ]);
    expect(counts[0].departments).toEqual(["SECURITY", "HOUSEKEEPING"]);
    expect(counts[0].lastAt).toBe("2026-12-03T10:00:00Z");
    expect(catalog.label(counts[0])).toBe("Autre · Odeur de fumée");
  });
});

describe("« Autre » suggestions", () => {
  const name = (other_problem: string, department: string, recent: number, total = recent, last_at = "2026-12-01T10:00:00Z") => ({ other_problem, department, recent, total, last_at });

  it("treats small words, case and accents as the same problem, not other words", () => {
    expect(sameProblem("beaucoup de bruit au niveau du plafond", "Beaucoup de bruit au niveau de plafond")).toBe(true);
    expect(sameProblem("Odeur d’humidité", "odeur d'HUMIDITE")).toBe(true);
    expect(sameProblem("Odeur de fumée", "Odeur d’humidité")).toBe(false);
    expect(sameProblem("Bruit", "Bruit au plafond")).toBe(false);
  });

  it("proposes a name given 3 times in the window, its near spellings counted with it", () => {
    const out = suggestOtherProblems(
      [
        name("beaucoup de bruit au niveau du plafond", "TECHNICAL", 2, 2, "2026-12-03T10:00:00Z"),
        name("beaucoup de bruit au niveau de plafond", "HOUSEKEEPING", 1, 3),
        name("Odeur de fumée", "SECURITY", 2, 9),
      ],
      []
    );
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ label: "Beaucoup de bruit au niveau du plafond", department: "TECHNICAL", recent: 3, total: 5, existing: null });
    // exact stored spellings, for the move
    expect(out[0].names.map((n) => n.text)).toEqual(["beaucoup de bruit au niveau du plafond", "beaucoup de bruit au niveau de plafond"]);
  });

  it("points at an item of that service already named so", () => {
    const listed = item("odeur", "Odeur d’humidité", "HOUSEKEEPING", 10);
    const out = suggestOtherProblems([name("odeur d'humidite", "HOUSEKEEPING", 4)], [listed]);
    expect(out[0].existing).toBe(listed);
  });

  it("leaves out names under the threshold and ignores blank words", () => {
    expect(suggestOtherProblems([name("Fuite", "TECHNICAL", 2, 40), name("  ", "TECHNICAL", 9)], [])).toEqual([]);
  });
});
