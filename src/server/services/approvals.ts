import type { ApprovalType, Prisma } from "@prisma/client";
import { prisma, type Tx } from "../db";
import type { Ctx } from "../auth/context";
import { assertCan } from "../auth/context";
import { audit } from "../audit";
import { AppError, notFound } from "../errors";
import { notifyRoles } from "./notifications";

/**
 * Management approval requests. Exceptions (duplicate billing, PO over-allocation,
 * rate adjustments, overrides) must be requested by one user and decided by a
 * different user holding approvals.decide. Approved exceptions are single-use.
 */
export async function requestApproval(ctx: Ctx, input: { type: ApprovalType; entityType: string; entityId: string; reason: string; summary?: string; payload?: Record<string, unknown> }, tx: Tx = prisma) {
  if (!input.reason || input.reason.trim().length < 10) throw new AppError("VALIDATION", "A reason of at least 10 characters is required");
  const existing = await tx.approvalRequest.findFirst({ where: { type: input.type, entityType: input.entityType, entityId: input.entityId, status: "PENDING" } });
  if (existing) throw new AppError("CONFLICT", "An approval request for this item is already pending");
  const req = await tx.approvalRequest.create({
    data: {
      type: input.type, entityType: input.entityType, entityId: input.entityId, reason: input.reason,
      summary: input.summary ?? `${input.type.replace(/_/g, " ").toLowerCase()} for ${input.entityType} ${input.entityId}`,
      payload: (input.payload ?? undefined) as Prisma.InputJsonValue | undefined, requestedById: ctx.userId,
    },
  });
  await audit(tx, ctx, "approval.request", "approval_request", req.id, { after: req, reason: input.reason });
  await notifyRoles(["MANAGING_DIRECTOR", "OPERATIONS_MANAGER"], { type: "APPROVAL_REQUESTED", title: `Approval requested: ${req.summary}`, body: input.reason, link: `/approvals`, severity: "MEDIUM", dedupeKey: `approval:${req.id}` }, tx);
  return req;
}

export async function listApprovals(ctx: Ctx, status?: string) {
  assertCan(ctx, "approvals.decide", "invoices.write", "po.write", "workorders.write");
  return prisma.approvalRequest.findMany({
    where: status ? { status: status as never } : {},
    include: { requestedBy: { select: { name: true } }, decidedBy: { select: { name: true } } },
    orderBy: { createdAt: "desc" }, take: 200,
  });
}

export async function decideApproval(ctx: Ctx, id: string, decision: "APPROVED" | "REJECTED", note?: string | null) {
  assertCan(ctx, "approvals.decide");
  return prisma.$transaction(async (tx) => {
    const req = await tx.approvalRequest.findUnique({ where: { id } });
    if (!req) throw notFound("Approval request");
    if (req.status !== "PENDING") throw new AppError("CONFLICT", "This request has already been decided");
    if (req.requestedById === ctx.userId && !ctx.isSystem) throw new AppError("SELF_APPROVAL", "You cannot approve your own request");
    const updated = await tx.approvalRequest.update({ where: { id }, data: { status: decision, decidedById: ctx.userId, decidedAt: new Date(), decisionNote: note ?? null } });
    await audit(tx, ctx, `approval.${decision.toLowerCase()}`, "approval_request", id, { before: req, after: updated, reason: note ?? undefined });
    let effect: unknown = null;
    if (decision === "APPROVED" && req.type === "RATE_ADJUSTMENT") {
      const { createRateCorrectionDraft } = await import("./invoices");
      effect = await createRateCorrectionDraft(tx, ctx, req);
    }
    return { request: updated, effect };
  });
}

/** Validates and consumes a single-use approved exception inside the caller's transaction. */
export async function consumeApproval(tx: Tx, id: string, type: ApprovalType, entityType: string, entityId: string) {
  const req = await tx.approvalRequest.findUnique({ where: { id } });
  if (!req || req.type !== type || req.entityType !== entityType || req.entityId !== entityId) {
    throw new AppError("FORBIDDEN", "The approval reference does not match this action");
  }
  if (req.status !== "APPROVED") throw new AppError("FORBIDDEN", "The exception has not been approved");
  if (req.consumedAt) throw new AppError("FORBIDDEN", "This approved exception has already been used");
  await tx.approvalRequest.update({ where: { id }, data: { consumedAt: new Date() } });
  return req;
}
