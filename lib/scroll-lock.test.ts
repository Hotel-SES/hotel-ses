import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { lockScroll } from "./scroll-lock";

const root = { clientWidth: 1265, style: { overflow: "" } };
const body = { style: { overflow: "", paddingRight: "" } };

beforeEach(() => {
  vi.stubGlobal("window", { innerWidth: 1280 });
  vi.stubGlobal("document", { documentElement: root, body });
});
afterEach(() => vi.unstubAllGlobals());

describe("lockScroll", () => {
  it("locks the root and never the body, which would unstick the side menu", () => {
    const release = lockScroll();
    expect(root.style.overflow).toBe("hidden");
    expect(body.style.overflow).toBe("");
    expect(body.style.paddingRight).toBe("15px");
    release();
    expect(root.style.overflow).toBe("");
    expect(body.style.paddingRight).toBe("");
  });

  it("stays locked until the last pop-up closes, in any order", () => {
    const first = lockScroll();
    const second = lockScroll();
    first();
    first();
    expect(root.style.overflow).toBe("hidden");
    second();
    expect(root.style.overflow).toBe("");
  });
});
