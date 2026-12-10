import { defineConfig } from "@playwright/test";
import { readFileSync, existsSync } from "node:fs";

// The standalone server does not read .env itself; pass it through.
const fileEnv: Record<string, string> = {};
if (existsSync(".env")) for (const line of readFileSync(".env", "utf8").split("\n")) {
  const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?(.*?)"?\s*$/);
  if (m) fileEnv[m[1]] = m[2];
}

/** Browser smoke tests against a running app with the demo seed (npm run db:seed). */
const PORT = Number(process.env.E2E_PORT ?? 3100);
export default defineConfig({
  testDir: "tests/e2e",
  timeout: 60_000,
  workers: 1,
  reporter: [["list"]],
  use: {
    baseURL: process.env.E2E_BASE_URL ?? `http://localhost:${PORT}`, trace: "off",
    // Optional: point at a pre-installed Chromium instead of running `npx playwright install`.
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM_PATH ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM_PATH } : {},
  },
  webServer: process.env.E2E_BASE_URL ? undefined : {
    command: `node scripts/copy-standalone-assets.mjs && PORT=${PORT} node .next/standalone/server.js`, url: `http://localhost:${PORT}/api/health`, reuseExistingServer: true, timeout: 120_000,
    env: { ...fileEnv, ...(process.env as Record<string, string>), HOSTNAME: "127.0.0.1" },
  },
});
