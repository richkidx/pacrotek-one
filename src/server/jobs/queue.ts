import type { Prisma } from "@prisma/client";
import { prisma, type Tx } from "../db";

/**
 * Durable job queue on PostgreSQL (integration_jobs). The unique idempotency key
 * guarantees a job is enqueued once; the worker claims jobs with
 * FOR UPDATE SKIP LOCKED so multiple workers never process the same job.
 */
export async function enqueueJob(tx: Tx, type: string, idempotencyKey: string, payload: Record<string, unknown>, runAfter?: Date) {
  const existing = await tx.integrationJob.findUnique({ where: { idempotencyKey } });
  if (existing) return existing;
  return tx.integrationJob.create({ data: { type, idempotencyKey, payload: payload as Prisma.InputJsonValue, runAfter: runAfter ?? new Date() } });
}

export async function claimJobs(limit = 5) {
  return prisma.$queryRaw<Array<{ id: string; type: string; payload: unknown; attempts: number; max_attempts: number }>>`
    UPDATE integration_jobs SET status = 'RUNNING', attempts = attempts + 1, updated_at = now()
    WHERE id IN (
      SELECT id FROM integration_jobs WHERE status IN ('PENDING','FAILED') AND run_after <= now() AND attempts < max_attempts
      ORDER BY run_after FOR UPDATE SKIP LOCKED LIMIT ${limit}
    ) RETURNING id, type, payload, attempts, max_attempts`;
}

export async function completeJob(id: string, result: unknown) {
  await prisma.integrationJob.update({ where: { id }, data: { status: "SUCCEEDED", result: (result ?? null) as Prisma.InputJsonValue, lastError: null } });
}

export async function failJob(id: string, attempts: number, maxAttempts: number, err: unknown) {
  const backoffSec = Math.min(3600, 30 * 2 ** attempts);
  await prisma.integrationJob.update({
    where: { id },
    data: { status: attempts >= maxAttempts ? "DEAD" : "FAILED", lastError: String(err instanceof Error ? err.message : err).slice(0, 2000), runAfter: new Date(Date.now() + backoffSec * 1000) },
  });
}
