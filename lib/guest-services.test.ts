import { describe, expect, it } from "vitest";
import { SERVICE_NOTE_MAX, byPeriod, checkService, type GuestLevel, type ServiceDraft } from "./guest-services";

const NOW = Date.parse("2027-01-02T09:00:00Z");
const draft = (change: Partial<ServiceDraft> = {}): ServiceDraft => ({ roomId: 7, type: "gateau", level: "STANDARD", note: " Pour deux ", due: "2027-01-02T18:00", ...change });
const problem = (change: Partial<ServiceDraft>) => {
  const checked = checkService(draft(change), NOW);
  return "problem" in checked ? checked.problem : null;
};

describe("a guest service", () => {
  it("is saved with its time in Hammamet and a tidy note", () => {
    expect(checkService(draft(), NOW)).toEqual({ row: { room_id: 7, type: "gateau", guest_level: "STANDARD", note: "Pour deux", due_at: "2027-01-02T17:00:00.000Z" } });
  });

  it("needs a room, a type, a level, a note and a time to come", () => {
    expect(problem({ roomId: NaN })).toMatch(/chambre/);
    expect(problem({ type: "" })).toMatch(/service/);
    expect(problem({ level: "GOLD" as GuestLevel })).toMatch(/client/);
    expect(problem({ note: "  " })).toMatch(/souhaite/);
    expect(problem({ note: "a".repeat(SERVICE_NOTE_MAX + 1) })).toMatch(/500/);
    expect(problem({ due: "" })).toMatch(/date/);
    expect(problem({ due: "2027-01-02T10:00" })).toMatch(/passée/);
  });

  it("keeps a late time when only the rest is corrected", () => {
    const seen = { room_id: 7, type: "gateau", guest_level: "STANDARD" as const, note: "Pour deux", due_at: "2027-01-02T08:00:00+00:00" };
    expect(checkService(draft({ note: "Pour trois", due: "2027-01-02T09:00" }), NOW, seen)).toEqual({ row: { ...seen, note: "Pour trois" } });
  });
});

it("services are listed by day, the top VIPs first within each", () => {
  const service = (id: number, due_at: string, guest_level: GuestLevel = "STANDARD") => ({ id, due_at, guest_level });
  const groups = byPeriod(
    [
      service(1, "2027-01-02T12:00:00Z"),
      service(2, "2027-01-02T20:00:00Z", "TOP_VIP"),
      service(3, "2027-01-02T23:30:00Z", "VIP"),
      service(4, "2027-01-09T12:00:00Z", "TOP_VIP"),
      service(5, "2027-01-02T08:00:00Z"),
      service(6, "2027-01-02T15:00:00Z", "VIP"),
    ],
    NOW
  );
  expect(groups.map((g) => [g.period, g.services.map((s) => s.id)])).toEqual([
    ["En retard", [5]],
    ["Aujourd’hui", [2, 6, 1]],
    ["Demain", [3]],
    ["Plus tard", [4]],
  ]);
});
