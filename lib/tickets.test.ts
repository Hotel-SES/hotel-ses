import { describe, expect, it } from "vitest";
import { cleanResolutionNote, deadlineBy, doneBy, RESOLUTION_NOTE_MAX, deadlineState, isRequestSeen, lateFor, minutesLate, REOPEN_DAYS, reopenable, requestSeen, UNDO_WINDOW_MS, undoRefusal, type RequestStatusFields } from "./tickets";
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

describe("minutesLate", () => {
  it("counts the minutes past the deadline of an open request", () => {
    expect(minutesLate({ status: "OPEN", sla_deadline: minutesAgo(25) }, at)).toBe(25);
    expect(minutesLate({ status: "IN_PROGRESS", sla_deadline: minutesAgo(130) }, at)).toBe(130);
  });
  it("is null before the deadline, once resolved, or without a deadline", () => {
    expect(minutesLate({ status: "OPEN", sla_deadline: minutesAgo(-10) }, at)).toBeNull();
    expect(minutesLate({ status: "OPEN", sla_deadline: minutesAgo(0) }, at)).toBeNull();
    expect(minutesLate({ status: "RESOLVED", sla_deadline: minutesAgo(90) }, at)).toBeNull();
    expect(minutesLate({ status: "OPEN", sla_deadline: undefined }, at)).toBeNull();
  });
  it("reads as minutes, hours or days", () => {
    expect([lateFor(25), lateFor(130), lateFor(3 * 24 * 60 + 5)]).toEqual(["25 min", "2 h", "3 j"]);
  });
});

describe("deadlineState", () => {
  // a 4 h window: created 60 min ago, due in 180 min
  const normal = { status: "OPEN" as const, created_at: minutesAgo(60), reopened_at: null, sla_deadline: minutesAgo(-180) };
  it("has time left, then is soon in the last quarter of its window, then late", () => {
    expect(deadlineState(normal, at)).toEqual({ kind: "ok", minutesLeft: 180 });
    expect(deadlineState({ ...normal, created_at: minutesAgo(180), sla_deadline: minutesAgo(-60) }, at)).toEqual({ kind: "soon", minutesLeft: 60 });
    expect(deadlineState({ ...normal, created_at: minutesAgo(179), sla_deadline: minutesAgo(-61) }, at)).toEqual({ kind: "ok", minutesLeft: 61 });
    expect(deadlineState({ ...normal, created_at: minutesAgo(300), sla_deadline: minutesAgo(60) }, at)).toEqual({ kind: "late", minutesLate: 60 });
  });
  it("is soon in the last 5 minutes of a short window", () => {
    const urgent = { ...normal, created_at: minutesAgo(9), sla_deadline: minutesAgo(-6) };
    expect(deadlineState(urgent, at)?.kind).toBe("ok");
    expect(deadlineState({ ...urgent, created_at: minutesAgo(10), sla_deadline: minutesAgo(-5) }, at)?.kind).toBe("soon");
  });
  it("counts a reopened request's window from the reopen", () => {
    const reopened = { ...normal, created_at: minutesAgo(3000), reopened_at: minutesAgo(10), sla_deadline: minutesAgo(-230) };
    expect(deadlineState(reopened, at)).toEqual({ kind: "ok", minutesLeft: 230 });
  });
  it("is null once resolved or without a deadline", () => {
    expect(deadlineState({ ...normal, status: "RESOLVED" }, at)).toBeNull();
    expect(deadlineState({ ...normal, sla_deadline: undefined }, at)).toBeNull();
  });
});

describe("deadlineBy", () => {
  it("gives the time today and the date another day, in hotel time", () => {
    expect(deadlineBy(minutesAgo(-30), at)).toMatch(/^avant \d\d:\d\d$/);
    expect(deadlineBy(minutesAgo(-3 * 24 * 60), at)).toMatch(/^avant le \d\d\/12\/2026 à \d\d:\d\d$/);
  });
});

describe("the note on what was done", () => {
  it("is trimmed, and refused when empty, too long or not text", () => {
    expect(cleanResolutionNote("  Joint remplacé ")).toBe("Joint remplacé");
    for (const bad of ["", "   ", undefined, 3, "a".repeat(RESOLUTION_NOTE_MAX + 1)]) expect(cleanResolutionNote(bad)).toBeNull();
  });

  it("credits whoever had the request, else whoever marked it resolved", () => {
    expect(doneBy({ assigned_to: { full_name: "Walid", role: "" }, resolved_by: { full_name: "Sarra" } })).toBe("Walid");
    expect(doneBy({ assigned_to: undefined, resolved_by: { full_name: "Sarra" } })).toBe("Sarra");
  });
});
