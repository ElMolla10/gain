import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    environment: "node",
    include: ["test/**/*.test.ts", "src/**/*.test.ts"],
    // Vitest 4 is slower on the SQLite suites; several of those tests already
    // ran within a few hundred ms of the 5s default and now cross it.
    testTimeout: 30000,
  },
});
