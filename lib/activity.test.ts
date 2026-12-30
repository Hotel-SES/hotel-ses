import { describe, expect, it } from "vitest";
import { ACTIVITY_ENTITY_LABEL, ACTIVITY_PHRASE, activityEntity, activityPhrase, type ActivityAction } from "./activity";
import { activityDetail } from "./activity-text";
import { problemCatalog } from "./problems";

const problems = problemCatalog([
  { id: 1, department: "TECHNICAL", code: "A/C", label: "Climatisation", position: 10, archived_at: null },
  { id: 2, department: "HOUSEKEEPING", code: "Towels", label: "Serviettes", position: 10, archived_at: null },
]);

describe("activity vocabulary", () => {
  it("files every action under a known rubrique", () => {
    for (const action of Object.keys(ACTIVITY_PHRASE) as ActivityAction[]) expect(ACTIVITY_ENTITY_LABEL[activityEntity(action)]).toBeTruthy();
  });

  it("shows an action it does not know as it was stored", () => {
    expect(activityPhrase("request.resolve", "508")).toBe("a résolu la requête 508");
    expect(activityPhrase("staff.edit", "Ahmed Dridi")).toBe("a modifié la fiche d’Ahmed Dridi");
    expect(activityPhrase("staff.edit", "Sarra Bouslama")).toBe("a modifié la fiche de Sarra Bouslama");
    expect(activityPhrase("message.send", "1")).toBe("message.send");
  });
});

describe("activityDetail", () => {
  it("describes a changed deadline by its time and the one before", () => {
    expect(activityDetail({ action: "list.deadline", details: { label: "Haute", minutes: 45, previous_minutes: 60 } })).toBe("45 min · avant : 1 h");
    expect(activityDetail({ action: "list.deadline", details: { label: "Minibar", minutes: null, previous_minutes: 90 } })).toBe("retiré · avant : 1 h 30");
  });

  it("describes a new request by service, problem and priority", () => {
    expect(activityDetail({ action: "request.create", details: { department: "TECHNICAL", category: "A/C", priority: "HIGH" } }, problems)).toBe("Service technique · Climatisation · Haute");
    expect(activityDetail({ action: "request.create", details: { department: "HOUSEKEEPING", category: "Towels", priority: "STANDARD" } }, problems)).toBe("Gouvernance · Serviettes");
    expect(activityDetail({ action: "request.create", details: { department: "SECURITY", category: "Other", other_problem: "Fenêtre forcée" } }, problems)).toBe("Sécurité · Autre · Fenêtre forcée");
  });

  it("says who a request moved from and to", () => {
    expect(activityPhrase("request.assign", "508")).toBe("a affecté la requête 508");
    expect(activityDetail({ action: "request.assign", details: { from: "Karim", to: "Sami" } })).toBe("de Karim à Sami");
    expect(activityDetail({ action: "request.assign", details: { to: "Sami" } })).toBe("à Sami");
    expect(activityDetail({ action: "request.assign", details: {} })).toBe("");
  });

  it("names arrivals, departures and cleaning states", () => {
    expect(activityDetail({ action: "room.stay", details: { state: "OCCUPIED" } })).toBe("Arrivée");
    expect(activityDetail({ action: "room.stay", details: { state: "VACANT_DIRTY" } })).toBe("Départ");
    expect(activityDetail({ action: "room.cleaning", details: { status: "CLEAN" } })).not.toBe("");
  });

  it("shows a role change as before and after", () => {
    expect(activityDetail({ action: "account.edit", details: { role: "it", previous_role: "reception" } })).toBe("Accès réception → Accès informatique");
    expect(activityDetail({ action: "account.create", details: { role: "rh", employee_added: true } })).toBe("Accès RH · employé ajouté");
  });

  it("lists the fields of an edited employee in words", () => {
    expect(activityDetail({ action: "staff.edit", details: { fields: ["full_name", "phone_number"] } })).toBe("nom, téléphone");
    expect(activityDetail({ action: "staff.hours", details: { weekdays: [1, 2], start: "08:30", end: "17:15" } })).toBe("lundi, mardi · 08:30 – 17:15");
    expect(activityDetail({ action: "staff.hours", details: { weekdays: [7], day_off: true } })).toBe("dimanche · repos");
    expect(activityDetail({ action: "staff.day", details: { date: "2026-11-30", plan: "usual", worked: "07:00-15:30" } })).toBe("30/11/2026 · fait : 07:00 – 15:30");
    expect(activityDetail({ action: "staff.absence", details: { from: "2026-12-02", to: "2026-12-04", kind: "sick" } })).toBe("Maladie · du 02/12/2026 au 04/12/2026");
  });

  it("says nothing when the label is enough, or when details are missing", () => {
    expect(activityDetail({ action: "request.resolve", details: {} })).toBe("");
    expect(activityDetail({ action: "room.stay", details: {} })).toBe("");
  });
});
