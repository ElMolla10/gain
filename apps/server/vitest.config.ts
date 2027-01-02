import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    environment: "node",
    include: ["test/**/*.test.ts"],
    // The sync fault-injection cases loop several full syncs and exceed the 5s default on Vitest 4.
    testTimeout: 30000,
  },
});
