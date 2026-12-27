import { defineConfig } from "vitest/config";

// Tests that read the JSON config in config/ (ICP presets, CAEN codes, qualification rules).
export default defineConfig({
  test: { environment: "node", include: ["tests/prospect/**/*.test.ts"] },
});
