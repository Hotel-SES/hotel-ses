import { describe, expect, it } from "vitest";
import { REMINDER_NOTE_MAX, REMINDER_TITLE_MAX, reminderDay, reminderProblem } from "./reminders";

describe("reminders", () => {
  it("needs a title and a day with a time", () => {
    expect(reminderProblem({ title: "Appeler le fournisseur", at: "2026-12-03T10:00" })).toBeNull();
    expect(reminderProblem({ title: "   ", at: "2026-12-03T10:00" })).not.toBeNull();
    expect(reminderProblem({ title: "x", at: "2026-12-03" })).not.toBeNull();
    expect(reminderProblem({ title: "x", at: "" })).not.toBeNull();
  });

  it("refuses a title or a note too long for the database", () => {
    expect(reminderProblem({ title: "x".repeat(REMINDER_TITLE_MAX + 1), at: "2026-12-03T10:00" })).not.toBeNull();
    expect(reminderProblem({ title: "x", note: "y".repeat(REMINDER_NOTE_MAX + 1), at: "2026-12-03T10:00" })).not.toBeNull();
  });

  it("files a reminder under its hotel day, not the UTC one", () => {
    // 23:30 in Tunis (UTC+1) is 22:30 UTC the same day; 00:30 in Tunis is the previous day in UTC
    expect(reminderDay({ remind_at: "2026-12-03T22:30:00Z" })).toBe("2026-12-03");
    expect(reminderDay({ remind_at: "2026-12-03T23:30:00Z" })).toBe("2026-12-04");
  });
});
