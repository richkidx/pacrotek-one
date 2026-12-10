import { Prisma, type ApprovalRequest, type InvoiceStatus } from "@prisma/client";
import { prisma, type Tx } from "../db";
import type { Ctx } from "../auth/context";
import { assertCan, can } from "../auth/context";
import { audit } from "../audit";
import { AppError, notFound } from "../errors";
import type { z } from "zod";
import type { invoiceSchema } from "../validation";
import { D, lineTax, lineTotal, round2, sum, toBase, type CurrencyCode } from "@/lib/money";
import { addDays, dateOnly, daysBetween, todayJm } from "@/lib/dates";
import { fxFields } from "./fx";
import { nextNumber } from "./numbering";
import { recomputeWorkOrder } from "./workorders";
import { consumeApproval, requestApproval } from "./approvals";
import { getSetting } from "./settings";
import { enqueueJob } from "../jobs/queue";

export type AgingBucket = "CURRENT" | "D1_30" | "D31_60" | "D61_90" | "D90_PLUS";
export const AGING_LABEL: Record<AgingBucket, string> = { CURRENT: "Current", D1_30: "1–30 days", D31_60: "31–60 days", D61_90: "61–90 days", D90_PLUS: "Over 90 days" };

export function agingBucket(dueDate: Date, today: Date): AgingBucket {
  const overdue = daysBetween(dueDate, today);
  if (overdue <= 0) return "CURRENT";
  if (overdue <= 30) return "D1_30";
  if (overdue <= 60) return "D31_60";
  if (overdue <= 90) return "D61_90";
  return "D90_PLUS";
}

function invoiceScope(ctx: Ctx): Prisma.InvoiceWhereInput {
  if (can(ctx, "invoices.read")) return {};
  if (can(ctx, "portal.view") && ctx.customerId) return { customerId: ctx.customerId, status: { not: "DRAFT" } };
  throw new AppError("FORBIDDEN", "You do not have access to invoices");
}

export async function listInvoices(ctx: Ctx, f: { customerId?: string; projectId?: string; status?: string; view?: string; q?: string; bucket?: string } = {}) {
  const today = todayJm();
  const rows = await prisma.invoice.findMany({
    where: {
      AND: [invoiceScope(ctx),
        f.customerId ? { customerId: f.customerId } : {}, f.projectId ? { projectId: f.projectId } : {},
        f.status ? { status: f.status as InvoiceStatus } : {},
        f.q ? { OR: [{ number: { contains: f.q, mode: "insensitive" } }, { externalId: { contains: f.q, mode: "insensitive" } }] } : {},
        f.view === "overdue" || f.view === "outstanding" || f.bucket ? { status: { in: ["ISSUED", "PARTIALLY_PAID"] }, balance: { gt: 0 } } : {},
        f.view === "overdue" ? { dueDate: { lt: today } } : {},
      ],
    },
    include: { customer: { select: { id: true, name: true } }, project: { select: { id: true, number: true } }, purchaseOrder: { select: { id: true, poNumber: true } } },
    orderBy: [{ invoiceDate: "desc" }, { number: "desc" }],
  });
  const mapped = rows.map((i) => {
    const open = ["ISSUED", "PARTIALLY_PAID"].includes(i.status) && D(i.balance).gt(0);
    const bucket = open ? agingBucket(i.dueDate, today) : null;
    return { ...i, aging: bucket, overdue: bucket !== null && bucket !== "CURRENT", balanceBase: toBase(i.balance, i.exchangeRate).toFixed(2) };
  });
  return f.bucket ? mapped.filter((i) => i.aging === f.bucket) : mapped;
}

export async function getInvoice(ctx: Ctx, id: string) {
  const inv = await prisma.invoice.findFirst({
    where: { AND: [invoiceScope(ctx), { id }] },
    include: {
      customer: true, project: true, purchaseOrder: true, relatedInvoice: true, relatedInvoices: true,
      items: { include: { workOrder: { select: { id: true, number: true, agreedRate: true, currency: true } } } },
      woAllocations: { include: { workOrder: { select: { id: true, number: true, scope: true } } } },
      paymentAllocations: { include: { payment: true } },
    },
  });
  if (!inv) throw notFound("Invoice");
  const discrepancies = can(ctx, "invoices.read") ? detectLineDiscrepancies(inv.items) : [];
  return { ...inv, discrepancies };
}

type ItemWithWo = { id: string; workOrderId: string | null; quantity: Prisma.Decimal; unitPrice: Prisma.Decimal; lineTotal: Prisma.Decimal; workOrder: { id: string; number: string; agreedRate: Prisma.Decimal | null; currency: string } | null };

/** Compares each invoiced work-order line with the agreed contractual rate. */
export function detectLineDiscrepancies(items: ItemWithWo[]) {
  const out: Array<{ itemId: string; workOrderId: string; workOrderNumber: string; invoiced: string; agreed: string; difference: string; currency: string }> = [];
  const byWo = new Map<string, ItemWithWo[]>();
  for (const it of items) if (it.workOrderId && it.workOrder?.agreedRate) byWo.set(it.workOrderId, [...(byWo.get(it.workOrderId) ?? []), it]);
  for (const [woId, its] of byWo) {
    const invoiced = sum(its.map((i) => i.lineTotal));
    const agreed = D(its[0].workOrder!.agreedRate!);
    if (!invoiced.equals(agreed)) {
      out.push({ itemId: its[0].id, workOrderId: woId, workOrderNumber: its[0].workOrder!.number, invoiced: invoiced.toFixed(2), agreed: agreed.toFixed(2), difference: agreed.minus(invoiced).toFixed(2), currency: its[0].workOrder!.currency });
    }
  }
  return out;
}

export interface CreateInvoiceResult { id: string; number: string; warnings: string[] }

export async function createInvoice(ctx: Ctx, input: z.infer<typeof invoiceSchema>, txIn?: Tx): Promise<CreateInvoiceResult> {
  assertCan(ctx, "invoices.write");
  const run = async (tx: Tx): Promise<CreateInvoiceResult> => {
    const warnings: string[] = [];
    const customer = await tx.customer.findFirst({ where: { id: input.customerId, deletedAt: null } });
    if (!customer) throw new AppError("VALIDATION", "Customer not found");
    const isCredit = input.type === "CREDIT_NOTE";
    if ((isCredit || input.type === "RATE_CORRECTION") && !input.relatedInvoiceId) throw new AppError("VALIDATION", "Credit notes and rate corrections must reference the original invoice");

    // ── Work order lines: ownership, currency, readiness, duplicate billing ──
    const woIds = [...new Set(input.lines.map((l) => l.workOrderId).filter(Boolean) as string[])];
    const wos = await tx.workOrder.findMany({
      where: { id: { in: woIds }, deletedAt: null },
      include: { invoiceAllocations: { where: { isVoided: false, isPrimaryBilling: true }, include: { invoice: { select: { number: true } } } }, poAllocations: true },
    });
    if (wos.length !== woIds.length) throw new AppError("VALIDATION", "One or more work orders were not found");
    const exceptionFor = new Map<string, string>();
    for (const wo of wos) {
      if (wo.customerId !== input.customerId) throw new AppError("VALIDATION", `${wo.number} belongs to a different customer`);
      if (wo.currency !== input.currency) throw new AppError("VALIDATION", `${wo.number} is priced in ${wo.currency}; the invoice is in ${input.currency}`);
      const alreadyBilled = wo.invoiceAllocations.length > 0;
      if (input.type === "INVOICE") {
        if (alreadyBilled) {
          const approvalId = input.exceptionApprovalIds?.[wo.id];
          if (!approvalId) {
            throw new AppError("DUPLICATE_BILLING", `${wo.number} has already been billed on ${wo.invoiceAllocations.map((a) => a.invoice.number).join(", ")}. A management-approved exception is required to bill it again.`, { workOrderId: wo.id });
          }
          await consumeApproval(tx, approvalId, "DUPLICATE_BILLING_EXCEPTION", "work_order", wo.id);
          exceptionFor.set(wo.id, approvalId);
          warnings.push(`${wo.number}: billed again under approved exception`);
        } else if (wo.financialStatus !== "READY_FOR_INVOICING") {
          throw new AppError("VALIDATION", `${wo.number} is not ready for invoicing (${wo.financialStatus.replace(/_/g, " ").toLowerCase()})`);
        }
      }
    }

    // ── Purchase order: same customer & currency, auto-detect, PO value limit ──
    let purchaseOrderId = input.purchaseOrderId;
    if (!purchaseOrderId) {
      const poIds = [...new Set(wos.flatMap((w) => w.poAllocations.map((a) => a.purchaseOrderId)))];
      if (poIds.length === 1) purchaseOrderId = poIds[0];
      else if (poIds.length > 1) warnings.push("Work orders span multiple POs — invoice not linked to a single PO");
    }

    const taxDefault = (await getSetting<boolean>("tax.gct.enabled", tx)) ? String(await getSetting<string>("tax.gct.rate", tx)) : "0";
    const sign = isCredit ? -1 : 1;
    const lines = input.lines.map((l) => {
      const net = lineTotal(l.quantity, l.unitPrice).times(sign);
      const rate = l.taxRate ?? taxDefault;
      return { workOrderId: l.workOrderId, description: l.description, quantity: D(l.quantity), unitPrice: D(l.unitPrice), taxRate: D(rate), lineTotal: net, taxAmount: lineTax(net, rate) };
    });
    const subtotal = round2(sum(lines.map((l) => l.lineTotal)));
    const taxAmount = round2(sum(lines.map((l) => l.taxAmount)));
    const total = subtotal.plus(taxAmount);

    if (purchaseOrderId) {
      const po = await tx.purchaseOrder.findUnique({ where: { id: purchaseOrderId }, include: { invoices: { where: { status: { not: "VOID" } } } } });
      if (!po || po.customerId !== input.customerId) throw new AppError("VALIDATION", "Purchase order not found for this customer");
      if (po.currency !== input.currency) throw new AppError("PO_CURRENCY_MISMATCH", `PO is in ${po.currency}; invoice is in ${input.currency}`);
      const used = sum(po.invoices.map((i) => i.subtotal));
      const after = used.plus(subtotal);
      if (subtotal.gt(0) && after.gt(D(po.totalValue))) {
        if (!input.poExceptionApprovalId) {
          throw new AppError("PO_OVER_ALLOCATION", `This invoice would bring PO ${po.poNumber} to ${after.toFixed(2)} ${po.currency}, above its value of ${D(po.totalValue).toFixed(2)}. Remaining: ${D(po.totalValue).minus(used).toFixed(2)}.`);
        }
        await consumeApproval(tx, input.poExceptionApprovalId, "PO_OVER_ALLOCATION_EXCEPTION", "purchase_order", po.id);
        warnings.push("PO value exceeded under approved exception");
      }
    }

    const invoiceDate = dateOnly(input.invoiceDate);
    const dueDate = input.dueDate ? dateOnly(input.dueDate) : addDays(invoiceDate, customer.paymentTermsDays);
    const fx = await fxFields(total, input.currency as CurrencyCode, invoiceDate, tx);
    const prefix = isCredit ? "CN" : input.type === "DEBIT_NOTE" ? "DN" : input.type === "RATE_CORRECTION" ? "RC" : "INV";
    const number = await nextNumber(tx, prefix, { year: invoiceDate.getUTCFullYear() });

    const inv = await tx.invoice.create({
      data: {
        number, type: input.type, status: "DRAFT", customerId: input.customerId, projectId: input.projectId ?? wos[0]?.projectId ?? null,
        purchaseOrderId, relatedInvoiceId: input.relatedInvoiceId, invoiceDate, dueDate, currency: input.currency,
        subtotal, taxAmount, total, amountPaid: 0, balance: total, exchangeRate: fx.exchangeRate, exchangeRateDate: fx.exchangeRateDate,
        totalBase: fx.base, notes: input.notes, externalId: input.externalId, externalSystem: input.externalId ? "REFRENS" : null,
        createdById: ctx.userId, items: { create: lines },
      },
    });
    // Billing allocations (reserved at draft stage so two drafts can't bill the same work)
    for (const wo of wos) {
      const amt = sum(lines.filter((l) => l.workOrderId === wo.id).map((l) => l.lineTotal));
      const primary = input.type === "INVOICE" && !exceptionFor.has(wo.id);
      const approvalId = exceptionFor.get(wo.id) ?? (input.type !== "INVOICE" ? await correctionApprovalFor(tx, input, wo.id) : null);
      if (!primary && !approvalId) throw new AppError("FORBIDDEN", `${input.type.replace("_", " ").toLowerCase()} lines for ${wo.number} require an approved adjustment request`);
      await tx.invoiceWorkOrderAllocation.create({ data: { invoiceId: inv.id, workOrderId: wo.id, amount: amt, isPrimaryBilling: primary, approvalRequestId: approvalId } });
    }
    await audit(tx, ctx, "invoice.create", "invoice", inv.id, { after: { number, total: total.toFixed(2), currency: input.currency, workOrders: woIds, warnings } });
    return { id: inv.id, number, warnings };
  };
  if (txIn) return run(txIn);
  try {
    return await prisma.$transaction(run, { isolationLevel: "Serializable" });
  } catch (e) {
    // DB-level guard (partial unique index) — catches races between concurrent requests.
    if (e instanceof Prisma.PrismaClientKnownRequestError && e.code === "P2002") {
      throw new AppError("DUPLICATE_BILLING", "This work order has just been billed on another invoice");
    }
    throw e;
  }
}

async function correctionApprovalFor(tx: Tx, input: z.infer<typeof invoiceSchema>, woId: string): Promise<string | null> {
  const appr = await tx.approvalRequest.findFirst({
    where: { type: "RATE_ADJUSTMENT", entityType: "invoice", entityId: input.relatedInvoiceId ?? "", status: "APPROVED", payload: { path: ["workOrderId"], equals: woId } },
    orderBy: { decidedAt: "desc" },
  });
  return appr?.id ?? null;
}

export async function issueInvoice(ctx: Ctx, id: string) {
  assertCan(ctx, "invoices.finalize");
  return prisma.$transaction(async (tx) => {
    const inv = await tx.invoice.findUnique({ where: { id }, include: { woAllocations: true } });
    if (!inv) throw notFound("Invoice");
    if (inv.status !== "DRAFT") throw new AppError("FINALIZED", "Only draft invoices can be issued");
    // A credit note carries no receivable of its own: it is applied to the original invoice.
    const isCredit = inv.type === "CREDIT_NOTE";
    const updated = await tx.invoice.update({ where: { id }, data: { status: "ISSUED", finalizedAt: new Date(), finalizedById: ctx.userId, ...(isCredit ? { balance: 0 } : {}) } });
    if (isCredit && inv.relatedInvoiceId) await recomputeInvoice(tx, inv.relatedInvoiceId);
    for (const a of inv.woAllocations) await recomputeWorkOrder(tx, a.workOrderId, ctx.userId);
    await audit(tx, ctx, "invoice.issue", "invoice", id, { before: { status: "DRAFT" }, after: { status: "ISSUED" } });
    // Sync to external invoicing platform (mock unless configured) – idempotent per invoice.
    if (!inv.externalId) await enqueueJob(tx, "REFRENS_PUSH_INVOICE", `refrens-push:${id}`, { invoiceId: id });
    return updated;
  });
}

export async function voidInvoice(ctx: Ctx, id: string, reason: string) {
  assertCan(ctx, "invoices.finalize");
  if (!reason || reason.trim().length < 10) throw new AppError("VALIDATION", "A void reason of at least 10 characters is required");
  return prisma.$transaction(async (tx) => {
    const inv = await tx.invoice.findUnique({ where: { id }, include: { woAllocations: true, paymentAllocations: { include: { payment: true } } } });
    if (!inv) throw notFound("Invoice");
    if (inv.status === "VOID") throw new AppError("CONFLICT", "Invoice is already void");
    if (D(inv.amountPaid).gt(0) || inv.paymentAllocations.some((p) => p.payment.status === "PENDING_VERIFICATION")) {
      throw new AppError("FINALIZED", "Invoices with payments cannot be voided — issue a credit note instead");
    }
    await tx.invoiceWorkOrderAllocation.updateMany({ where: { invoiceId: id }, data: { isVoided: true } });
    const updated = await tx.invoice.update({ where: { id }, data: { status: "VOID", voidReason: reason, balance: 0 } });
    for (const a of inv.woAllocations) await recomputeWorkOrder(tx, a.workOrderId, ctx.userId);
    await audit(tx, ctx, "invoice.void", "invoice", id, { before: { status: inv.status }, after: { status: "VOID" }, reason });
    return updated;
  });
}

export async function deleteDraftInvoice(ctx: Ctx, id: string) {
  assertCan(ctx, "invoices.write");
  return prisma.$transaction(async (tx) => {
    const inv = await tx.invoice.findUnique({ where: { id }, include: { woAllocations: true } });
    if (!inv) throw notFound("Invoice");
    if (inv.status !== "DRAFT" || inv.finalizedAt) throw new AppError("FINALIZED", "Only drafts can be deleted");
    await tx.invoice.delete({ where: { id } });
    for (const a of inv.woAllocations) await recomputeWorkOrder(tx, a.workOrderId, ctx.userId);
    await audit(tx, ctx, "invoice.delete_draft", "invoice", id, { before: { number: inv.number, total: inv.total } });
  });
}

/** Rate discrepancies across all issued invoices (brief §14 example: USD 9,000 vs 9,500). */
export async function rateDiscrepancies(ctx: Ctx) {
  assertCan(ctx, "invoices.read");
  const items = await prisma.invoiceItem.findMany({
    where: { workOrderId: { not: null }, invoice: { status: { in: ["ISSUED", "PARTIALLY_PAID", "PAID"] }, type: "INVOICE" } },
    include: { workOrder: { select: { id: true, number: true, agreedRate: true, currency: true } }, invoice: { select: { id: true, number: true, customerId: true, customer: { select: { name: true } } } } },
  });
  const byInvoice = new Map<string, typeof items>();
  for (const it of items) byInvoice.set(it.invoiceId, [...(byInvoice.get(it.invoiceId) ?? []), it]);
  const pending = await prisma.approvalRequest.findMany({ where: { type: "RATE_ADJUSTMENT", status: { in: ["PENDING", "APPROVED"] } } });
  const out = [];
  for (const [, its] of byInvoice) {
    for (const d of detectLineDiscrepancies(its)) {
      const inv = its[0].invoice;
      const existing = pending.find((p) => p.entityId === inv.id && (p.payload as { workOrderId?: string } | null)?.workOrderId === d.workOrderId);
      out.push({ ...d, invoiceId: inv.id, invoiceNumber: inv.number, customer: inv.customer.name, adjustmentStatus: existing?.status ?? null });
    }
  }
  return out;
}

/** Propose (never auto-issue) an adjustment: creates an approval request. */
export async function proposeRateAdjustment(ctx: Ctx, invoiceId: string, workOrderId: string, reason: string) {
  assertCan(ctx, "invoices.write");
  const inv = await getInvoice(ctx, invoiceId);
  const d = inv.discrepancies.find((x) => x.workOrderId === workOrderId);
  if (!d) throw new AppError("VALIDATION", "No rate discrepancy found for this work order on this invoice");
  return requestApproval(ctx, {
    type: "RATE_ADJUSTMENT", entityType: "invoice", entityId: invoiceId, reason,
    summary: `Rate adjustment ${d.difference} ${d.currency} on ${inv.number} / ${d.workOrderNumber}`,
    payload: { workOrderId, difference: d.difference, currency: d.currency, invoiced: d.invoiced, agreed: d.agreed },
  });
}

/** Called when a RATE_ADJUSTMENT approval is granted: creates a DRAFT correction (debit) or credit note for review. */
export async function createRateCorrectionDraft(tx: Tx, ctx: Ctx, req: ApprovalRequest) {
  const p = req.payload as { workOrderId: string; difference: string; currency: string; invoiced: string; agreed: string };
  const orig = await tx.invoice.findUniqueOrThrow({ where: { id: req.entityId } });
  const wo = await tx.workOrder.findUniqueOrThrow({ where: { id: p.workOrderId } });
  const diff = D(p.difference);
  const isCredit = diff.isNeg();
  return createInvoice({ ...ctx, permissions: new Set([...ctx.permissions, "invoices.write"]) }, {
    customerId: orig.customerId, projectId: orig.projectId, purchaseOrderId: null, relatedInvoiceId: orig.id,
    type: isCredit ? "CREDIT_NOTE" : "RATE_CORRECTION", invoiceDate: new Date().toISOString().slice(0, 10), dueDate: null,
    currency: orig.currency, notes: `Rate correction for ${wo.number} on ${orig.number}: invoiced ${p.invoiced}, agreed ${p.agreed}. Approval ${req.id}.`,
    externalId: null, poExceptionApprovalId: null,
    lines: [{ workOrderId: wo.id, description: `Rate correction – ${wo.number} (agreed ${p.agreed} vs invoiced ${p.invoiced} ${p.currency})`, quantity: "1", unitPrice: diff.abs().toFixed(2), taxRate: undefined }],
  }, tx);
}

/** Recalculate invoice paid/balance/status from VERIFIED payments and issued credit notes. */
export async function recomputeInvoice(tx: Tx, invoiceId: string) {
  const inv = await tx.invoice.findUniqueOrThrow({
    where: { id: invoiceId },
    include: { paymentAllocations: { include: { payment: true } }, woAllocations: true, relatedInvoices: { where: { type: "CREDIT_NOTE", status: { notIn: ["DRAFT", "VOID"] } } } },
  });
  if (inv.status === "VOID" || inv.status === "DRAFT" || inv.type === "CREDIT_NOTE") return inv;
  const paid = round2(sum(inv.paymentAllocations.filter((a) => a.payment.status === "VERIFIED").map((a) => a.amount)));
  const credits = round2(sum(inv.relatedInvoices.map((c) => D(c.total).abs())));
  const balance = D(inv.total).minus(paid).minus(credits);
  const status: InvoiceStatus = paid.isZero() && credits.isZero() ? "ISSUED" : balance.lte(0) ? "PAID" : "PARTIALLY_PAID";
  const updated = await tx.invoice.update({ where: { id: invoiceId }, data: { amountPaid: paid, balance, status } });
  for (const a of inv.woAllocations) await recomputeWorkOrder(tx, a.workOrderId);
  return updated;
}

export async function agingSummary(ctx: Ctx) {
  assertCan(ctx, "finance.view");
  const open = await listInvoices(ctx, { view: "outstanding" });
  const buckets: Record<AgingBucket, Prisma.Decimal> = { CURRENT: D(0), D1_30: D(0), D31_60: D(0), D61_90: D(0), D90_PLUS: D(0) };
  for (const i of open) if (i.aging && i.type !== "CREDIT_NOTE") buckets[i.aging] = buckets[i.aging].plus(i.balanceBase);
  return (Object.keys(buckets) as AgingBucket[]).map((k) => ({ bucket: k, label: AGING_LABEL[k], amountBase: buckets[k].toFixed(2) }));
}

export const _today = todayJm;
