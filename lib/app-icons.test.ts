import { describe, expect, it } from "vitest";
import { appImageFile, appImageUrl, appImageVersion, parseAppImageFile } from "./app-icons";

describe("app images", () => {
  it("reads back every file name it writes", () => {
    for (const file of ["icon-16.png", "icon-512.png", "maskable-192.png", "apple-touch-icon.png", "splash-750x1334.png"]) {
      const image = parseAppImageFile(file);
      expect(image).not.toBeNull();
      expect(appImageFile(image!)).toBe(file);
    }
  });

  it("refuses sizes and names it does not draw", () => {
    for (const file of ["icon-999.png", "maskable-48.png", "splash-1x1.png", "icon-16.jpg", "../icon-16.png"]) expect(parseAppImageFile(file)).toBeNull();
  });

  it("changes version with each new logo, and with the initial when there is none", () => {
    expect(appImageVersion({ name: "Hôtel Méditerranée", logo_path: "1/logo-9c7ba0f61ca745b5.jpg" })).toBe("logo-9c7ba0f61ca745b5");
    expect(appImageVersion({ name: "Hôtel Méditerranée", logo_path: null })).toBe("initial-M");
    expect(appImageUrl({ name: "X", logo_path: "1/logo-ab.png" }, { kind: "icon", size: 32 })).toBe("/brand/icon-32.png?v=logo-ab");
  });

  it("gives launch screens a new address when the hotel's name changes, icons only with the logo", () => {
    const splash = { kind: "splash", width: 750, height: 1334 } as const;
    const before = { name: "Hôtel Méditerranée", logo_path: "1/logo-ab.png" };
    const after = { ...before, name: "Hôtel Méditerranée Thalasso" };
    expect(appImageVersion(before, splash)).toMatch(/^logo-ab-[0-9a-f]{8}$/);
    expect(appImageVersion(after, splash)).not.toBe(appImageVersion(before, splash));
    expect(appImageVersion(after, { kind: "icon", size: 192 })).toBe(appImageVersion(before, { kind: "icon", size: 192 }));
  });
});
