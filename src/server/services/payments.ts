import { prisma } from "../db";
import type { Ctx } from "../auth/context";
import { assertCan } from "../auth/context";
import { audit } from "../audit";
import { AppError, notFound } from "../errors";
import type { z } from "zod";
import type { paymentSchema } from "../validation";
import { D, round2, sum } from "@/lib/money";
import { dateOnly } from "@/lib/dates";
import { fxFields } from "./fx";
import { recomputeInvoice } from "./invoices";

export async function listPayments(ctx: Ctx, f: { customerId?: string; status?: string } = {}) {
  assertCan(ctx, "payments.read");
  return prisma.payment.findMany({
    where: { ...(f.customerId ? { customerId: f.customerId } : {}), ...(f.status ? { status: f.status as never } : {}) },
    include: { customer: { select: { id: true, name: true } }, allocations: { include: { invoice: { select: { id: true, number: true } } } } },
    orderBy: { paymentDate: "desc" },
  });
}

export async function getPayment(ctx: Ctx, id: string) {
  assertCan(ctx, "payments.read");
  const p = await prisma.payment.findUnique({ where: { id }, include: { customer: true, allocations: { include: { invoice: true } } } });
  if (!p) throw notFound("Payment");
  return p;
}

/**
 * Record a payment. It stays PENDING_VERIFICATION and does NOT change invoice
 * balances until verified (automation rule 9).
 */
export async function recordPayment(ctx: Ctx, input: z.infer<typeof paymentSchema>) {
  assertCan(ctx, "payments.write");
  return prisma.$transaction(async (tx) => {
    const paymentDate = dateOnly(input.paymentDate);
    const totalAlloc = round2(sum(input.allocations.map((a) => a.amount)));
    if (totalAlloc.gt(D(input.amount))) throw new AppError("OVERPAYMENT", `Allocations (${totalAlloc.toFixed(2)}) exceed the payment amount (${D(input.amount).toFixed(2)})`);
    for (const a of input.allocations) {
      const inv = await tx.invoice.findUnique({ where: { id: a.invoiceId }, include: { paymentAllocations: { include: { payment: true } } } });
      if (!inv || inv.customerId !== input.customerId) throw new AppError("VALIDATION", "Invoice not found for this customer");
      if (!["ISSUED", "PARTIALLY_PAID"].includes(inv.status)) throw new AppError("VALIDATION", `${inv.number} is not open for payment (${inv.status})`);
      if (inv.currency !== input.currency) throw new AppError("VALIDATION", `${inv.number} is in ${inv.currency}; record the payment in the invoice currency (FX settlements: see docs)`);
      const pendingOther = sum(inv.paymentAllocations.filter((p) => p.payment.status === "PENDING_VERIFICATION").map((p) => p.amount));
      const available = D(inv.balance).minus(pendingOther);
      if (D(a.amount).gt(available)) throw new AppError("OVERPAYMENT", `Allocation to ${inv.number} (${D(a.amount).toFixed(2)}) exceeds its open balance (${available.toFixed(2)})`);
    }
    const fx = await fxFields(input.amount, input.currency, paymentDate, tx);
    const p = await tx.payment.create({
      data: {
        reference: input.reference, customerId: input.customerId, paymentDate, amount: D(input.amount), currency: input.currency,
        exchangeRate: fx.exchangeRate, exchangeRateDate: fx.exchangeRateDate, amountBase: fx.base, method: input.method,
        bankAccount: input.bankAccount, notes: input.notes, createdById: ctx.userId,
        allocations: { create: input.allocations.map((a) => ({ invoiceId: a.invoiceId, amount: D(a.amount) })) },
      },
    });
    await audit(tx, ctx, "payment.record", "payment", p.id, { after: { ...p, allocations: input.allocations } });
    return p;
  }, { isolationLevel: "Serializable" });
}

/** Verification applies the payment to invoices. Segregation of duties: recorder cannot verify. */
export async function verifyPayment(ctx: Ctx, id: string, decision: "VERIFIED" | "REJECTED", note?: string | null) {
  assertCan(ctx, "payments.verify");
  return prisma.$transaction(async (tx) => {
    const p = await tx.payment.findUnique({ where: { id }, include: { allocations: true } });
    if (!p) throw notFound("Payment");
    if (p.status !== "PENDING_VERIFICATION") throw new AppError("CONFLICT", `Payment is already ${p.status.toLowerCase()}`);
    if (p.createdById === ctx.userId && !ctx.isSystem) throw new AppError("SELF_APPROVAL", "A different authorised user must verify a payment you recorded");
    const updated = await tx.payment.update({ where: { id }, data: { status: decision, verifiedById: ctx.userId, verifiedAt: new Date(), notes: note ? [p.notes, note].filter(Boolean).join("\n") : p.notes } });
    for (const a of p.allocations) {
      const inv = await recomputeInvoice(tx, a.invoiceId);
      if (D(inv.balance).lt(0)) throw new AppError("OVERPAYMENT", `Verifying would overpay ${inv.number}`);
    }
    await audit(tx, ctx, `payment.${decision.toLowerCase()}`, "payment", id, { before: { status: p.status }, after: { status: decision }, reason: note ?? undefined });
    return updated;
  }, { isolationLevel: "Serializable" });
}
