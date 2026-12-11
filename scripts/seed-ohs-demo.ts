/** Adds the demonstration OHS documents to an existing demo database (npm run db:seed:ohs). */
import { PrismaClient } from "@prisma/client";
import { seedOhsDemo } from "../src/server/seed/ohs-demo";

const prisma = new PrismaClient();
async function main() {
  if (process.env.DEMO_MODE !== "true") throw new Error("Refusing to add demo OHS documents: DEMO_MODE is not true");
  const r = await seedOhsDemo(prisma);
  console.log(r.created ? `Added ${r.created} demo OHS documents.` : "OHS documents already exist – nothing added.");
}
main().catch((e) => { console.error(e.message); process.exit(1); }).finally(() => prisma.$disconnect());
