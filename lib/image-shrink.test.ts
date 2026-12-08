import { describe, expect, it } from "vitest";
import { SHRINK_SKIP_BYTES, alreadyLight, fitWithin, isShrinkable, keepShrunk, renamed } from "./image-shrink";

describe("image shrinking", () => {
  it("shrinks the longest side, keeping the proportions", () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 1600, height: 1200 });
    expect(fitWithin(3000, 4000)).toEqual({ width: 1200, height: 1600 });
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(10000, 1)).toEqual({ width: 1600, height: 1 });
  });

  it("redraws pictures, never GIFs (their animation) nor SVG", () => {
    for (const type of ["image/jpeg", "image/png", "image/webp", "image/heic"]) expect(isShrinkable(type)).toBe(true);
    for (const type of ["image/gif", "image/svg+xml", "application/pdf", ""]) expect(isShrinkable(type)).toBe(false);
  });

  it("leaves a small picture within the size as it is", () => {
    expect(alreadyLight({ type: "image/jpeg", size: 120_000 }, 1200, 900)).toBe(true);
    expect(alreadyLight({ type: "image/jpeg", size: SHRINK_SKIP_BYTES + 1 }, 1200, 900)).toBe(false);
    expect(alreadyLight({ type: "image/png", size: 120_000 }, 2400, 900)).toBe(false);
    // light, but only Safari shows HEIC: converted
    expect(alreadyLight({ type: "image/heic", size: 120_000 }, 1200, 900)).toBe(false);
  });

  it("keeps the shrunk picture unless the original was within the size and lighter", () => {
    expect(keepShrunk({ type: "image/jpeg", size: 4_000_000 }, 300_000, 4000, 3000)).toBe(true);
    // a big picture is always brought down to the size, even if the bytes barely move
    expect(keepShrunk({ type: "image/png", size: 200_000 }, 250_000, 3000, 2000)).toBe(true);
    expect(keepShrunk({ type: "image/png", size: 400_000 }, 500_000, 1200, 800)).toBe(false);
    expect(keepShrunk({ type: "image/heic", size: 400_000 }, 500_000, 1200, 800)).toBe(true);
  });

  it("renames to the new format", () => {
    expect(renamed("IMG_1234.HEIC", "image/webp")).toBe("IMG_1234.webp");
    expect(renamed("capture.png", "image/jpeg")).toBe("capture.jpg");
    expect(renamed("photo.final.jpeg", "image/webp")).toBe("photo.final.webp");
    expect(renamed("sans-extension", "image/webp")).toBe("sans-extension.webp");
    expect(renamed(".png", "image/webp")).toBe("image.webp");
  });
});
