import { describe, expect, it } from "vitest";
import { jobCatalog, serviceCatalog, type JobItem } from "./lists";

const job = (code: string, label: string, position: number, archived = false): JobItem => ({ id: position, code, label, department: null, position, archived_at: archived ? "2026-12-04T10:00:00Z" : null });

describe("services", () => {
  const services = serviceCatalog(
    [
      { code: "RECEPTION", name: "Réception", receives_requests: false },
      { code: "HOUSEKEEPING", name: "Gouvernance", receives_requests: true },
      { code: "TECHNICAL", name: "Service technique", receives_requests: true },
    ],
    (code) => `?${code}`
  );

  it("offers only the services that receive requests, keeping an old request's", () => {
    expect(services.options().map((o) => o.value)).toEqual(["HOUSEKEEPING", "TECHNICAL"]);
    expect(services.options("RECEPTION").map((o) => o.label)).toEqual(["Gouvernance", "Service technique", "Réception"]);
    expect(services.receives("RECEPTION")).toBe(false);
  });

  it("starts a form on Service technique when it receives requests, else on the first", () => {
    expect(services.first()).toBe("TECHNICAL");
    expect(serviceCatalog([{ code: "SECURITY", name: "Sécurité", receives_requests: true }], String).first()).toBe("SECURITY");
    expect(serviceCatalog([], String).first()).toBe("");
  });

  it("names an unknown service through the fallback", () => {
    expect(services.name("SPA")).toBe("?SPA");
  });
});

describe("job titles", () => {
  const jobs = jobCatalog([job("waiter", "Serveur", 20), job("receptionist", "Réceptionniste", 10), job("cook", "Cuisinier", 30, true)]);

  it("labels codes from the list, unknown ones readable", () => {
    expect(jobs.label("cook")).toBe("Cuisinier");
    expect(jobs.label("night_auditor")).toBe("Night auditor");
  });

  it("offers active jobs in order, and an employee's archived one", () => {
    expect(jobs.options().map((o) => o.value)).toEqual(["receptionist", "waiter"]);
    expect(jobs.options("cook").map((o) => o.value)).toEqual(["receptionist", "waiter", "cook"]);
    expect(jobs.offered("cook")).toBe(false);
  });
});
