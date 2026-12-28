import { describe, expect, it } from "vitest";
import { requestLabel, requestLinkForAssignee, safeLink, timeAgo } from "./notifications";

describe("notifications", () => {
  it("names a request by its room and problem", () => {
    expect(requestLabel("1204", "Climatisation inefficace")).toBe("Chambre 1204 · Climatisation inefficace");
    expect(requestLabel(null, "Climatisation inefficace", "review")).toBe("Avis client · Climatisation inefficace");
    expect(requestLabel(null, "Autre · Odeur d’humidité")).toBe("Requête · Autre · Odeur d’humidité");
  });

  it("sends a team member to their workspace, the reception to the request", () => {
    expect(requestLinkForAssignee("TECHNICAL", 291)).toBe("/maintenance");
    expect(requestLinkForAssignee("HOUSEKEEPING", 291)).toBe("/housekeeping");
    expect(requestLinkForAssignee("CONCIERGE", 291)).toBe("/service");
    expect(requestLinkForAssignee("RECEPTION", 291)).toBe("/requests/291");
  });

  it("follows a link only inside the app", () => {
    expect(safeLink("/requests/291")).toBe("/requests/291");
    expect(safeLink("/calendar?view=day&date=2026-11-30")).toBe("/calendar?view=day&date=2026-11-30");
    for (const link of ["https://evil.example", "//evil.example", "javascript:alert(1)", "requests/1", "", null, undefined]) expect(safeLink(link)).toBeNull();
  });

  it("says how long ago in words", () => {
    const now = Date.parse("2026-11-30T18:00:00Z");
    expect(timeAgo("2026-11-30T17:59:45Z", now)).toBe("à l’instant");
    expect(timeAgo("2026-11-30T17:55:00Z", now)).toBe("il y a 5 min");
    expect(timeAgo("2026-11-30T15:00:00Z", now)).toBe("il y a 3 h");
    expect(timeAgo("2026-11-29T15:00:00Z", now)).toBe("hier");
    expect(timeAgo("2026-11-26T15:00:00Z", now)).toBe("il y a 4 j");
    // a clock slightly ahead on the server never gives a negative time
    expect(timeAgo("2026-11-30T18:00:30Z", now)).toBe("à l’instant");
  });
});
