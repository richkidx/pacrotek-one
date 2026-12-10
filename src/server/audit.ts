import type { Tx } from "./db";
import type { Ctx } from "./auth/context";
import { prisma } from "./db";

function clean(v: unknown) {
  if (v === undefined || v === null) return undefined;
  return JSON.parse(JSON.stringify(v, (k, val) => (k === "passwordHash" || k === "mfaSecret" ? "[redacted]" : val)));
}

export async function audit(
  tx: Tx | null,
  ctx: Ctx,
  action: string,
  entityType: string,
  entityId: string | null,
  data: { before?: unknown; after?: unknown; reason?: string } = {},
) {
  await (tx ?? prisma).auditLog.create({
    data: {
      userId: ctx.isSystem ? null : ctx.userId,
      action, entityType, entityId,
      before: clean(data.before), after: clean(data.after), reason: data.reason ?? null, ip: ctx.ip ?? null,
    },
  });
}
