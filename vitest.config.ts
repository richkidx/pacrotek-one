import { defineConfig } from "vitest/config";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

// Load .env without extra dependencies; real environment variables win.
const fileEnv: Record<string, string> = {};
if (existsSync(".env")) {
  for (const line of readFileSync(".env", "utf8").split("\n")) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?(.*?)"?\s*$/);
    if (m) fileEnv[m[1]] = m[2];
  }
}
const TEST_DATABASE_URL = process.env.TEST_DATABASE_URL ?? fileEnv.TEST_DATABASE_URL ?? "";
process.env.TEST_DATABASE_URL = TEST_DATABASE_URL; // visible to globalSetup

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: {
    include: ["tests/**/*.test.ts"],
    globalSetup: ["tests/global-setup.ts"],
    // Integration tests share one database: run files sequentially.
    fileParallelism: false,
    testTimeout: 30_000,
    hookTimeout: 60_000,
    env: {
      ...fileEnv,
      TEST_DATABASE_URL,
      DATABASE_URL: TEST_DATABASE_URL, // services always talk to the test database
      SESSION_SECRET: fileEnv.SESSION_SECRET ?? "test-secret-0123456789abcdef0123456789abcdef",
      STORAGE_LOCAL_DIR: "./storage-test",
      TZ: "UTC",
      PRISMA_LOG: "silent", // expected constraint violations are asserted, not logged
    },
  },
});
