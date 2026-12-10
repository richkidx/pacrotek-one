import { execSync } from "node:child_process";
import { assertTestDatabase } from "./db-guard";

/** Applies migrations to the dedicated test database before the suite runs. */
export default function setup() {
  const url = process.env.TEST_DATABASE_URL ?? "";
  assertTestDatabase(url);
  execSync("npx prisma migrate deploy", { env: { ...process.env, DATABASE_URL: url }, stdio: "pipe" });
}
