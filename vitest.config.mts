import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

/** Unit tests for the plain modules in lib/ (rules, wording and arithmetic; no browser, no database). */
export default defineConfig({
  // the same "@/…" imports as the app (tsconfig.json)
  resolve: { alias: { "@": fileURLToPath(new URL(".", import.meta.url)).replace(/[\/]$/, "") } },
  test: {
    include: ["lib/**/*.test.ts"],
    environment: "node",
  },
});
