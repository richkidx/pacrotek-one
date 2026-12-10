/**
 * Production-safe bootstrap (idempotent):
 *  1. roles, permissions and service types
 *  2. the first administrator, from BOOTSTRAP_ADMIN_EMAIL / BOOTSTRAP_ADMIN_PASSWORD, if no users exist
 *  3. demonstration data ONLY when DEMO_MODE=true
 */
import { execSync } from "node:child_process";
import { PrismaClient } from "@prisma/client";
import { seedBase } from "../src/server/seed/base";
import { hashPassword, passwordPolicyError } from "../src/server/auth/password";

const prisma = new PrismaClient();
async function main() {
  await seedBase(prisma);
  console.log("Roles, permissions and service types are up to date.");
  if (process.env.DEMO_MODE === "true") {
    execSync("npx tsx prisma/seed.ts", { stdio: "inherit" });
    return;
  }
  if ((await prisma.user.count()) > 0) return;
  const email = process.env.BOOTSTRAP_ADMIN_EMAIL, password = process.env.BOOTSTRAP_ADMIN_PASSWORD;
  if (!email || !password) { console.warn("No users yet: set BOOTSTRAP_ADMIN_EMAIL and BOOTSTRAP_ADMIN_PASSWORD and re-run to create the first administrator."); return; }
  const err = passwordPolicyError(password);
  if (err) throw new Error(`BOOTSTRAP_ADMIN_PASSWORD: ${err}`);
  const roles = await prisma.role.findMany({ where: { key: { in: ["SYSTEM_ADMIN", "MANAGING_DIRECTOR"] } } });
  await prisma.user.create({ data: { email: email.toLowerCase(), name: "Administrator", passwordHash: await hashPassword(password), roles: { create: roles.map((r) => ({ roleId: r.id })) } } });
  console.log(`Created administrator ${email}. Sign in, enrol MFA, then remove BOOTSTRAP_ADMIN_PASSWORD from the environment.`);
}
main().finally(() => prisma.$disconnect());
