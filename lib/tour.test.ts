import { describe, expect, it } from "vitest";
import { ROLES } from "./roles";
import { EDGE, placeCard, tourEnabled, tourKey, tourSteps } from "./tour";

describe("tourEnabled", () => {
  it("is off unless the setting says on", () => {
    for (const off of [undefined, "", "off", "false", "0", "no", "yes please"]) expect(tourEnabled(off)).toBe(false);
    for (const on of ["on", "true", "1", " ON ", "True"]) expect(tourEnabled(on)).toBe(true);
  });
});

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

describe("placeCard", () => {
  const screen = { width: 1280, height: 720 };
  const card = { width: 340, height: 180 };
  const inside = ({ top, left }: { top: number; left: number }) =>
    top >= EDGE && left >= EDGE && top + card.height <= screen.height - EDGE && left + card.width <= screen.width - EDGE;

  it("goes under a part near the top", () => {
    const at = placeCard({ top: 10, left: 900, width: 40, height: 40 }, card, screen);
    expect(at.top).toBe(62);
    expect(inside(at)).toBe(true);
  });

  it("goes above a part near the bottom", () => {
    const at = placeCard({ top: 600, left: 1180, width: 60, height: 60 }, card, screen);
    expect(at.top).toBe(600 - 12 - 180);
    expect(inside(at)).toBe(true);
  });

  it("goes beside a menu taller than the room around it", () => {
    const menu = { top: 90, left: 6, width: 250, height: 560 };
    const at = placeCard(menu, card, screen);
    expect(at.left).toBe(menu.left + menu.width + 12);
    expect(at.top).toBe(menu.top);
    expect(inside(at)).toBe(true);
  });

  it("stays on screen whatever the part", () => {
    for (const part of [null, { top: 0, left: 0, width: 1280, height: 720 }, { top: -50, left: -50, width: 20, height: 20 }]) {
      expect(inside(placeCard(part, card, screen))).toBe(true);
    }
  });
});
