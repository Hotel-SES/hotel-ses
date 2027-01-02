import { describe, expect, it } from "vitest";
import { PHOTO_MAX_BYTES, inOrder, isPhotoKind, photoKindFor, photoKindsFor, photoPathPattern, photoProblem } from "./photos";

describe("photos", () => {
  it("accepts photos only, up to the size limit", () => {
    expect(photoProblem("image/jpeg", 2_000_000)).toBeNull();
    expect(photoProblem("image/heic", 2_000_000)).toMatch(/Seules les photos/);
    expect(photoProblem("application/pdf", 10)).toMatch(/Seules les photos/);
    expect(photoProblem("image/png", PHOTO_MAX_BYTES + 1)).toMatch(/trop lourde/);
    expect(photoProblem("image/png", 0)).toMatch(/trop lourde/);
  });

  it("keeps a photo inside its request's folder", () => {
    const ok = "12/0b6f5c1e-8a9d-4f2b-9c3e-1d2e3f4a5b6c.jpg";
    expect(photoPathPattern("12").test(ok)).toBe(true);
    expect(photoPathPattern("1").test(ok)).toBe(false);
    expect(photoPathPattern("12").test("12/../13/x.jpg")).toBe(false);
  });

  it("shows photos from the first taken to the last", () => {
    const photos = [
      { id: 3, created_at: "2027-01-02T09:30:00+00:00" },
      { id: 2, created_at: "2027-01-02T08:00:00+00:00" },
      { id: 1, created_at: "2027-01-02T09:30:00+00:00" },
    ];
    expect(inOrder(photos).map((p) => p.id)).toEqual([2, 1, 3]);
  });

  it("files a photo as the problem until the request is taken, then as proof of the work", () => {
    expect(photoKindFor("OPEN")).toBe("problem");
    expect(photoKindFor("IN_PROGRESS")).toBe("proof");
    expect(photoKindsFor("OPEN")).toEqual(["problem"]);
    expect(photoKindsFor("RESOLVED")).toEqual(["problem", "proof"]);
    expect(isPhotoKind("proof")).toBe(true);
    expect(isPhotoKind("toString")).toBe(false);
  });
});
