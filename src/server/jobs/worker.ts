/**
 * Background worker: `npm run worker`. Processes integration_jobs with retries
 * and exponential backoff, and enqueues scheduled automation scans (idempotent
 * per day via idempotency keys, so multiple workers/restarts never duplicate).
 */
import { prisma } from "../db";
import { claimJobs, completeJob, failJob, enqueueJob } from "./queue";
import { handlers } from "./handlers";
import { isoDateJm } from "@/lib/dates";

const SCHEDULED = ["OVERDUE_INVOICE_SCAN", "CERT_EXPIRY_SCAN", "OHS_REVIEW_SCAN", "FLEET_DUE_SCAN", "DAILY_OPS_SUMMARY"];

export async function scheduleDaily() {
  const day = isoDateJm();
  for (const t of SCHEDULED) await enqueueJob(prisma, t, `${t}:${day}`, { day });
}

export async function runOnce() {
  const jobs = await claimJobs(10);
  for (const j of jobs) {
    const h = handlers[j.type];
    try {
      if (!h) throw new Error(`No handler for job type ${j.type}`);
      await completeJob(j.id, await h((j.payload ?? {}) as Record<string, unknown>));
    } catch (e) {
      console.error(`[worker] job ${j.type} ${j.id} failed`, e);
      await failJob(j.id, j.attempts, j.max_attempts, e);
    }
  }
  return jobs.length;
}

async function main() {
  console.log("[worker] PACROTEK ONE worker started");
  let stop = false;
  process.on("SIGTERM", () => (stop = true));
  process.on("SIGINT", () => (stop = true));
  while (!stop) {
    await scheduleDaily();
    const n = await runOnce();
    await new Promise((r) => setTimeout(r, n > 0 ? 500 : 15_000));
  }
  await prisma.$disconnect();
}

if (process.argv[1]?.endsWith("worker.ts")) main();
