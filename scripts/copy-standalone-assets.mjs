// Next.js standalone output does not include static assets or /public; copy them in.
import { cpSync, existsSync } from "node:fs";
if (existsSync(".next/standalone")) {
  cpSync(".next/static", ".next/standalone/.next/static", { recursive: true });
  if (existsSync("public")) cpSync("public", ".next/standalone/public", { recursive: true });
  console.log("Copied static assets into .next/standalone");
}
