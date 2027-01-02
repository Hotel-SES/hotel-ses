import { afterEach, describe, expect, it, vi } from "vitest";
import { checkHotelIdentity, hotelInitial, hotelLogoUrl, hotelPlace, hotelShortName, logoPathPattern, logoProblem, LOGO_MAX_BYTES } from "./hotel";

describe("hotel identity", () => {
  const valid = { name: "  Hôtel   Méditerranée ", description: " Face à la mer. ", city: " Hammamet ", country: "Tunisie", floor_report_reference: " ENG\r\nRévision 01 " };

  it("tidies spaces before saving", () => {
    expect(checkHotelIdentity(valid)).toEqual({ identity: { name: "Hôtel Méditerranée", description: "Face à la mer.", city: "Hammamet", country: "Tunisie", floor_report_reference: "ENG\nRévision 01" } });
  });

  it("refuses a missing name or country, and text too long", () => {
    expect(checkHotelIdentity({ ...valid, name: " A " })).toHaveProperty("problem");
    expect(checkHotelIdentity({ ...valid, country: "" })).toHaveProperty("problem");
    expect(checkHotelIdentity({ ...valid, description: "x".repeat(501) })).toHaveProperty("problem");
    expect(checkHotelIdentity({ ...valid, city: "x".repeat(81) })).toHaveProperty("problem");
    expect(checkHotelIdentity({ ...valid, floor_report_reference: "x".repeat(201) })).toHaveProperty("problem");
    expect(checkHotelIdentity({ ...valid, city: "" })).toHaveProperty("identity");
  });

  it("says where the hotel is with what is known", () => {
    expect(hotelPlace({ city: "Hammamet", country: "Tunisie" })).toBe("Hammamet, Tunisie");
    expect(hotelPlace({ city: " ", country: "Tunisie" })).toBe("Tunisie");
  });

  it("shortens the name for the home screen, without the « Hôtel » prefix", () => {
    expect(hotelShortName("Hôtel Méditerranée")).toBe("Méditerranée");
    expect(hotelShortName("hotel  Royal")).toBe("Royal");
    expect(hotelShortName("Dar El Marsa")).toBe("Dar El Marsa");
    expect(hotelShortName("Hôtel")).toBe("Hôtel");
    expect(hotelInitial("Hôtel Méditerranée")).toBe("M");
  });
});

describe("logo", () => {
  afterEach(() => vi.unstubAllEnvs());

  it("takes PNG, JPEG or WebP up to 1 MB", () => {
    expect(logoProblem("image/png", 20_000)).toBeNull();
    expect(logoProblem("image/webp", LOGO_MAX_BYTES)).toBeNull();
    expect(logoProblem("image/svg+xml", 2_000)).not.toBeNull();
    expect(logoProblem("image/jpeg", LOGO_MAX_BYTES + 1)).not.toBeNull();
    expect(logoProblem("image/png", 0)).not.toBeNull();
  });

  it("only accepts a file in the hotel's own folder, as the server names it", () => {
    const own = logoPathPattern(1);
    expect(own.test("1/logo-3fa9c0d1e2b34a5f.png")).toBe(true);
    expect(own.test("2/logo-3fa9c0d1e2b34a5f.png")).toBe(false);
    expect(own.test("1/../2/logo-a.png")).toBe(false);
    expect(own.test("1/logo-a.svg")).toBe(false);
    expect(own.test("11/logo-a.png")).toBe(false);
  });

  it("is read from the public bucket, or not at all", () => {
    vi.stubEnv("NEXT_PUBLIC_SUPABASE_URL", "https://example.supabase.co");
    expect(hotelLogoUrl({ logo_path: "1/logo-ab.png" })).toBe("https://example.supabase.co/storage/v1/object/public/hotel-public/1/logo-ab.png");
    expect(hotelLogoUrl({ logo_path: null })).toBeNull();
  });
});
