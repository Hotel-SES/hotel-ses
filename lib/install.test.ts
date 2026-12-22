import { describe, expect, it } from "vitest";
import { installState } from "./install";

const device = { installed: false, ios: false, offered: false, declined: false };

describe("installState", () => {
  it("offers nothing once installed, whatever the device", () => {
    expect(installState({ ...device, installed: true, ios: true, offered: true, declined: true })).toBe("none");
  });
  it("explains the steps on an iPhone, which has no prompt", () => {
    expect(installState({ ...device, ios: true })).toBe("ios");
  });
  it("shows the button while the browser offers it, even after a refusal", () => {
    expect(installState({ ...device, offered: true, declined: true })).toBe("prompt");
  });
  it("points to the browser's menu once its prompt was declined", () => {
    expect(installState({ ...device, declined: true })).toBe("menu");
  });
  it("offers nothing in a browser that cannot install", () => {
    expect(installState(device)).toBe("none");
  });
});
