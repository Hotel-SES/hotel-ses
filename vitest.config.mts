import { defineConfig } from "vitest/config";

/** Unit tests for the plain modules in lib/ (rules and arithmetic, no browser, no database). */
export default defineConfig({
  test: {
    include: ["lib/**/*.test.ts"],
    environment: "node",
  },
});
