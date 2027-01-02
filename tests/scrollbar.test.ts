import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const SHARED = join("app", "globals.css");
const sources = ["app", "components"].flatMap((root) =>
  readdirSync(root, { recursive: true, encoding: "utf8" })
    .filter((file) => /\.(tsx?|css)$/.test(file))
    .map((file) => join(root, file))
);

describe("scrollbar", () => {
  it("is styled once, for every element", () => {
    const css = readFileSync(SHARED, "utf8");
    expect(css).toMatch(/\* \{[^}]*scrollbar-width: thin;[^}]*scrollbar-color: var\(--border-hover\) transparent;/);
    expect(css.match(/scrollbar-color:/g)).toHaveLength(1);
    expect(css.match(/scrollbar-width:/g)).toHaveLength(2);
  });

  it("is hidden only on rows that are swiped sideways, such as tabs", () => {
    expect(readFileSync(SHARED, "utf8")).toMatch(/@utility swipe-row \{\s*overflow-x: auto;\s*scrollbar-width: none;\s*\}/);
    expect(readFileSync(join("components", "ui", "tab-bar.tsx"), "utf8")).toContain('"swipe-row"');
  });

  it("is not restyled or hidden by a screen or a component", () => {
    const own = sources.filter((file) => file !== SHARED && /scrollbar-(width|color|none|thin)|::-webkit-scrollbar|scrollbar(Width|Color)|no-scrollbar/.test(readFileSync(file, "utf8")));
    expect(own).toEqual([]);
  });
});
