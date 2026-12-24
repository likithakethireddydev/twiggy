import { defineConfig } from "vitest/config";
export default defineConfig({
  test: {
    globalSetup: "./test/setup.ts", fileParallelism: false, testTimeout: 20_000, hookTimeout: 30_000,
    env: { DATABASE_URL: process.env.TEST_DATABASE_URL ?? "postgres://postgres@localhost:5433/twiggy_test", JWT_SECRET: "test-secret-that-is-long-enough-for-hs256", RATE_LIMIT: "off", LLM_API_KEY: "", GEMINI_API_KEY: "", SIMULATOR_SPEED: "1" },
  },
});
