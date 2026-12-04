import { describe, expect, it } from "vitest";
import { jobCatalog, serviceCatalog, type JobItem, type Service } from "./lists";

const service = (id: number, code: string, name: string, receives: boolean, archived = false): Service => ({
  id,
  code,
  name,
  receives_requests: receives,
  archived_at: archived ? "2026-12-04T10:00:00Z" : null,
  system: false,
});

const job = (code: string, label: string, position: number, department: string, access: string, archived = false, locked = false): JobItem => ({
  id: position,
  code,
  label,
  department,
  position,
  archived_at: archived ? "2026-12-04T10:00:00Z" : null,
  access_role: access,
  locked,
});

describe("services", () => {
  const services = serviceCatalog(
    [service(1, "RECEPTION", "Réception", false), service(2, "HOUSEKEEPING", "Gouvernance", true), service(3, "TECHNICAL", "Service technique", true), service(4, "SPA", "Spa", true, true)],
    (code) => `?${code}`
  );

  it("offers only the open services that receive requests, keeping an old request's", () => {
    expect(services.options().map((o) => o.value)).toEqual(["HOUSEKEEPING", "TECHNICAL"]);
    expect(services.options("RECEPTION").map((o) => o.label)).toEqual(["Gouvernance", "Service technique", "Réception"]);
    expect(services.receives("RECEPTION")).toBe(false);
    expect(services.receives("SPA")).toBe(false);
  });

  it("offers every open service for a person, and keeps a person's archived one", () => {
    expect(services.staffOptions().map((o) => o.value)).toEqual(["RECEPTION", "HOUSEKEEPING", "TECHNICAL"]);
    expect(services.staffOptions("SPA").map((o) => o.value)).toEqual(["RECEPTION", "HOUSEKEEPING", "TECHNICAL", "SPA"]);
  });

  it("starts a form on Service technique when it receives requests, else on the first", () => {
    expect(services.first()).toBe("TECHNICAL");
    expect(serviceCatalog([service(1, "SECURITY", "Sécurité", true)], String).first()).toBe("SECURITY");
    expect(serviceCatalog([], String).first()).toBe("");
  });

  it("names a service from the database, an unknown one through the fallback", () => {
    expect(services.name("SPA")).toBe("Spa");
    expect(services.name("NOPE")).toBe("?NOPE");
  });
});

describe("fonctions", () => {
  const jobs = jobCatalog([
    job("waiter", "Serveur", 20, "FOOD", "staff"),
    job("receptionist", "Réceptionniste", 10, "RECEPTION", "reception"),
    job("cook", "Cuisinier", 30, "FOOD", "staff", true),
    job("chef", "Chef de cuisine", 15, "FOOD", "staff"),
    job("master", "Administrateur", 40, "MANAGEMENT", "admin", false, true),
    job("odd", "Étrange", 50, "FOOD", "superuser"),
  ]);

  it("labels codes from the list, unknown ones readable", () => {
    expect(jobs.label("cook")).toBe("Cuisinier");
    expect(jobs.label("night_auditor")).toBe("Night auditor");
  });

  it("offers active fonctions in order, and an employee's archived one", () => {
    expect(jobs.options().map((o) => o.value)).toEqual(["receptionist", "chef", "waiter", "master", "odd"]);
    expect(jobs.offered("cook")).toBe(false);
  });

  it("offers a service's own fonctions only, keeping an employee's", () => {
    expect(jobs.of("FOOD").map((o) => o.value)).toEqual(["chef", "waiter", "odd"]);
    expect(jobs.of("FOOD", "cook").map((o) => o.value)).toEqual(["chef", "waiter", "odd", "cook"]);
    expect(jobs.of("RECEPTION").map((o) => o.value)).toEqual(["receptionist"]);
    expect(jobs.of("NOPE")).toEqual([]);
  });

  it("gives the fonction's access and service; nothing for an unknown fonction or access", () => {
    expect(jobs.access("receptionist")).toBe("reception");
    expect(jobs.access("master")).toBe("admin");
    expect(jobs.access("odd")).toBeNull();
    expect(jobs.access("nope")).toBeNull();
    expect(jobs.service("waiter")).toBe("FOOD");
    expect(jobs.service("nope")).toBeNull();
  });
});
