import { describe, expect, it } from "vitest";
import { countOpenByKind, firstServiceOf, kindWords, requestKind } from "./request-kinds";

const services = ["FOOD_AND_BEVERAGE", "HOUSEKEEPING", "RECEPTION", "TECHNICAL"].map((value) => ({ value }));

describe("request kinds", () => {
  it("follows the service", () => {
    expect(requestKind("TECHNICAL")).toBe("intervention");
    expect(requestKind("HOUSEKEEPING")).toBe("demand");
    for (const code of ["RECEPTION", "FOOD_AND_BEVERAGE", "SECURITY", "spa-2"]) expect(requestKind(code)).toBe("complaint");
    expect(kindWords("TECHNICAL").label).toBe("Intervention");
  });

  it("starts a complaint at the reception, else at the first other service", () => {
    expect(firstServiceOf("complaint", services)).toBe("RECEPTION");
    expect(firstServiceOf("complaint", services.filter((s) => s.value !== "RECEPTION"))).toBe("FOOD_AND_BEVERAGE");
    expect(firstServiceOf("demand", services)).toBe("HOUSEKEEPING");
    expect(firstServiceOf("intervention", [{ value: "RECEPTION" }])).toBeUndefined();
  });

  it("counts the open ones per type", () => {
    const t = (department: string, status: string) => ({ department, status });
    expect(countOpenByKind([t("TECHNICAL", "OPEN"), t("TECHNICAL", "RESOLVED"), t("SECURITY", "IN_PROGRESS")])).toEqual({ complaint: 1, intervention: 1, demand: 0 });
  });
});
