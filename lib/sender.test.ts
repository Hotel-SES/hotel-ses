import { describe, expect, it } from "vitest";
import { senderKey } from "./sender";

const key = (address: string | null) => senderKey(address, "secret");

describe("the connection a guest form comes from", () => {
  it("is kept as a code that does not show the address", () => {
    expect(key("41.226.10.5")).toMatch(/^[0-9a-f]{64}$/);
    expect(key("41.226.10.5")).not.toBe(senderKey("41.226.10.5", "other"));
    expect(key(null)).toBeNull();
    expect(key("")).toBeNull();
  });

  it("is the visitor's, not the proxies' behind it", () => {
    expect(key("41.226.10.5, 10.0.0.1")).toBe(key("41.226.10.5"));
    expect(key("41.226.10.6")).not.toBe(key("41.226.10.5"));
    expect(key("::ffff:41.226.10.5")).toBe(key("41.226.10.5"));
  });

  it("is one for every IPv6 address of the same network", () => {
    expect(key("2001:db8:1:2:aaaa::1")).toBe(key("2001:0db8:0001:0002:bbbb:0:0:9"));
    expect(key("2001:db8:1:3::1")).not.toBe(key("2001:db8:1:2::1"));
    expect(key("2001:db8::1")).toBe(key("2001:db8:0:0:5::"));
  });
});
