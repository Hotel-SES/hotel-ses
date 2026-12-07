import { describe, expect, it } from "vitest";
import { UNDO_WINDOW_MS, undoRefusal, type RequestStatusFields } from "./tickets";

const at = Date.parse("2026-12-07T12:00:00Z");
const minutesAgo = (m: number) => new Date(at - m * 60_000).toISOString();
const open: RequestStatusFields = { id: 7, status: "OPEN", acknowledged_at: null, acknowledged_by_staff_id: null, assigned_staff_id: null, resolved_at: null, resolved_by_staff_id: null };

describe("undoRefusal", () => {
  it("lets one undo one's own recent take or resolve", () => {
    expect(undoRefusal(open, { ...open, status: "IN_PROGRESS", acknowledged_at: minutesAgo(1), acknowledged_by_staff_id: 3 }, 3, at)).toBeNull();
    const inProgress = { ...open, status: "IN_PROGRESS" as const, acknowledged_at: minutesAgo(30), acknowledged_by_staff_id: 3, assigned_staff_id: 3 };
    expect(undoRefusal(inProgress, { ...inProgress, status: "RESOLVED", resolved_at: minutesAgo(2), resolved_by_staff_id: 3 }, 3, at)).toBeNull();
  });

  it("refuses someone else's change, an old one, or a request changed since", () => {
    const taken = { ...open, status: "IN_PROGRESS" as const, acknowledged_at: minutesAgo(1), acknowledged_by_staff_id: 4 };
    expect(undoRefusal(open, taken, 3, at)).toMatch(/plus être annulé/);
    expect(undoRefusal(open, { ...taken, acknowledged_by_staff_id: 3, acknowledged_at: new Date(at - UNDO_WINDOW_MS - 1000).toISOString() }, 3, at)).toMatch(/plus être annulé/);
    expect(undoRefusal(open, { ...open }, 3, at)).toMatch(/plus être annulé/);
  });

  it("refuses to put back a resolved state, another request or a future date", () => {
    const resolvedNow = { ...open, status: "RESOLVED" as const, resolved_at: minutesAgo(1), resolved_by_staff_id: 3 };
    expect(undoRefusal({ ...open, status: "RESOLVED" }, resolvedNow, 3, at)).toMatch(/non valide/);
    expect(undoRefusal({ ...open, id: 8 }, resolvedNow, 3, at)).toMatch(/introuvable/);
    expect(undoRefusal({ ...open, acknowledged_at: new Date(at + 60_000).toISOString() }, resolvedNow, 3, at)).toMatch(/non valide/);
  });
});
