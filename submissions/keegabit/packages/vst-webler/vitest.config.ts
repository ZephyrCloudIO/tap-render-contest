import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    benchmark: { include: ["web/tests/**/*.bench.ts"] },
    environment: "node",
    include: ["web/tests/**/*.test.{ts,tsx}"],
  },
});
