import { defineConfig } from "vitest/config";

// The lead-discovery rules and providers. Tests that read files across the repo (convex/prospect,
// apps/web, config/) are in tests/prospect (vitest.prospect.mts, `pnpm test:prospect`).
export default defineConfig({
  test: {
    environment: "node",
    include: ["core/**/*.test.ts", "providers/**/*.test.ts"],
  },
});
