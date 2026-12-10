import { describe, expect, it } from "vitest";
import { isRequestSeen, REOPEN_DAYS, reopenable, requestSeen, UNDO_WINDOW_MS, undoRefusal, type RequestStatusFields } from "./tickets";
import type { Reclamation } from "@/utils/roomsData";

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

describe("requestSeen / isRequestSeen", () => {
  const ticket: Reclamation = { id: 4, room_id: 2, department: "TECHNICAL", category: "AC", description: "Bruit", priority: "HIGH", status: "OPEN", assigned_to: { full_name: "Tarek", role: "rh" } };

  it("keeps only what the editor changes, with null for empty", () => {
    expect(requestSeen(ticket)).toEqual({ department: "TECHNICAL", category: "AC", other_problem: null, priority: "HIGH", description: "Bruit", assigned_staff_id: null });
  });

  it("accepts what requestSeen makes and refuses anything else", () => {
    expect(isRequestSeen(requestSeen(ticket))).toBe(true);
    expect(isRequestSeen({ ...requestSeen(ticket), assigned_staff_id: 3 })).toBe(true);
    expect(isRequestSeen(null)).toBe(false);
    expect(isRequestSeen({ ...requestSeen(ticket), status: "OPEN" })).toBe(false); // an extra field
    expect(isRequestSeen({ ...requestSeen(ticket), assigned_staff_id: "3" })).toBe(false);
    expect(isRequestSeen({ ...requestSeen(ticket), other_problem: undefined })).toBe(false);
  });
});

describe("reopenable", () => {
  const day = 24 * 60;
  it("lets a request resolved less than REOPEN_DAYS ago be reopened, not later", () => {
    expect(reopenable({ status: "RESOLVED", resolved_at: minutesAgo(5) }, at)).toBe(true);
    expect(reopenable({ status: "RESOLVED", resolved_at: minutesAgo(REOPEN_DAYS * day - 1) }, at)).toBe(true);
    expect(reopenable({ status: "RESOLVED", resolved_at: minutesAgo(REOPEN_DAYS * day) }, at)).toBe(false);
  });
  it("only for a resolved request with its time", () => {
    expect(reopenable({ status: "IN_PROGRESS", resolved_at: minutesAgo(5) }, at)).toBe(false);
    expect(reopenable({ status: "RESOLVED", resolved_at: undefined }, at)).toBe(false);
  });
});
