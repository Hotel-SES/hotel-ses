import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { pageOf } from "@/lib/routes";

const APP = "app/(app)";
const SHAPES = readFileSync("components/features/skeletons/pages.tsx", "utf8");
const SHAPED = [...SHAPES.matchAll(/^ {2}"(\/[^"]+)":/gm)].map((m) => m[1]);

const files = (folder: string): string[] =>
  readdirSync(folder, { withFileTypes: true }).flatMap((entry) => (entry.isDirectory() ? files(join(folder, entry.name)) : [join(folder, entry.name)]));

const pages = files(APP)
  .filter((file) => file.endsWith("page.tsx") && !file.includes("@modal"))
  .map((file) => file.slice(APP.length, -"/page.tsx".length));

describe("loading states", () => {
  it("gives every page a placeholder of its own shape", () => {
    expect([...SHAPED].sort()).toEqual([...pages].sort());
  });

  it("finds the placeholder of an address", () => {
    expect(pageOf("/rooms", SHAPED)).toBe("/rooms");
    expect(pageOf("/rooms/1001", SHAPED)).toBe("/rooms/[number]");
    expect(pageOf("/arrivals/qr", SHAPED)).toBe("/arrivals/qr");
    expect(pageOf("/rooms/", SHAPED)).toBeUndefined();
    expect(pageOf("/unknown", SHAPED)).toBeUndefined();
  });

  it("shows it between two pages of a section that loads page by page", () => {
    const sections = [...new Set(pages.map((page) => page.split("/")[1]))].filter((section) => pages.filter((page) => page.split("/")[1] === section).length > 1);
    const missing = sections.filter((section) => !existsSync(join(APP, section, "loading.tsx")) && !existsSync(join(APP, section, "layout.tsx")));
    expect(missing).toEqual([]);
  });

  it("shows it in every pop-up opened by an address", () => {
    const popups = files(join(APP, "@modal")).filter((file) => file.endsWith("page.tsx") && file.includes("(.)"));
    expect(popups.filter((file) => !existsSync(file.replace("page.tsx", "loading.tsx")))).toEqual([]);
  });

  it("draws placeholders with the shared piece only", () => {
    const grey = [...files("app"), ...files("components")].filter((file) => file.endsWith(".tsx") && /animate-pulse[^"]*bg-surface|bg-surface[^"]*animate-pulse/.test(readFileSync(file, "utf8")));
    expect(grey).toEqual([]);
  });
});
