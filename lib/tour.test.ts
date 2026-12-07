import { describe, expect, it } from "vitest";
import { ROLES } from "./roles";
import { tourKey, tourSteps } from "./tour";

describe("tourSteps", () => {
  it("greets by first name and has an introduction for every role", () => {
    for (const role of ROLES) {
      const steps = tourSteps(role, "Syrine Ellouze");
      expect(steps[0].title).toBe("Bienvenue, Syrine");
      expect(steps[0].body.length).toBeGreaterThan(40);
      expect(steps.at(-1)!.target).toBeNull();
    }
  });

  it("points at each part of the shell once", () => {
    const targets = tourSteps("reception", "Ahmed").flatMap((s) => (s.target ? [s.target] : []));
    expect(new Set(targets).size).toBe(targets.length);
    expect(targets).toEqual(["menu", "search", "messages", "calendar", "bell", "fab"]);
  });

  it("keeps « seen » per person", () => {
    expect(tourKey("a")).not.toBe(tourKey("b"));
  });
});
