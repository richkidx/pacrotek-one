import { prisma } from "../db";
import type { Ctx } from "../auth/context";
import { assertCan } from "../auth/context";
import { audit } from "../audit";
import { AppError, notFound } from "../errors";
import type { z } from "zod";
import type { poSchema } from "../validation";
import { D, lineTotal, round2, sum } from "@/lib/money";
import { dateOnly, todayJm } from "@/lib/dates";
import { fxFields } from "./fx";
import { WORK_DONE } from "./workflow";
import { Prisma } from "@prisma/client";

type PoWithRel = Prisma.PurchaseOrderGetPayload<{ include: { allocations: true; invoices: true } }>;

/** PO balances: allocated to work orders, invoiced (net of tax, excl. void/draft), and remaining. */
export function poBalances(po: PoWithRel) {
  const allocated = sum(po.allocations.map((a) => a.amount));
  const invoiced = sum(po.invoices.filter((i) => !["VOID", "DRAFT"].includes(i.status)).map((i) => i.subtotal));
  const drafted = sum(po.invoices.filter((i) => i.status === "DRAFT").map((i) => i.subtotal));
  const total = D(po.totalValue);
  return {
    allocated: allocated.toFixed(2), invoiced: invoiced.toFixed(2), drafted: drafted.toFixed(2),
    remaining: total.minus(invoiced).toFixed(2), unallocated: total.minus(allocated).toFixed(2),
    underfunded: allocated.gt(total), utilisationPct: total.isZero() ? 0 : invoiced.div(total).times(100).toDecimalPlaces(1).toNumber(),
  };
}

export async function listPurchaseOrders(ctx: Ctx, f: { customerId?: string; projectId?: string; status?: string; q?: string; view?: string } = {}) {
  assertCan(ctx, "po.read");
  const rows = await prisma.purchaseOrder.findMany({
    where: {
      deletedAt: null, ...(f.customerId ? { customerId: f.customerId } : {}), ...(f.projectId ? { projectId: f.projectId } : {}),
      ...(f.status ? { status: f.status as never } : {}), ...(f.q ? { poNumber: { contains: f.q, mode: "insensitive" } } : {}),
    },
    include: { customer: { select: { id: true, name: true } }, project: { select: { id: true, number: true } }, allocations: true, invoices: true, _count: { select: { items: true } } },
    orderBy: { dateReceived: "desc" },
  });
  const out = rows.map((po) => ({ ...po, balances: poBalances(po) }));
  if (f.view === "outstanding") return out.filter((p) => p.status === "OPEN" && D(p.balances.remaining).gt(0));
  return out;
}

export async function getPurchaseOrder(ctx: Ctx, id: string) {
  assertCan(ctx, "po.read");
  const po = await prisma.purchaseOrder.findFirst({
    where: { id, deletedAt: null },
    include: {
      customer: true, project: true, items: { orderBy: { lineNumber: "asc" }, include: { serviceType: true } },
      allocations: { include: { workOrder: { include: { site: true } }, poItem: true } }, invoices: { orderBy: { invoiceDate: "desc" } },
    },
  });
  if (!po) throw notFound("Purchase order");
  return { ...po, balances: poBalances(po) };
}

export async function createPurchaseOrder(ctx: Ctx, input: z.infer<typeof poSchema>) {
  assertCan(ctx, "po.write");
  return prisma.$transaction(async (tx) => {
    const dup = await tx.purchaseOrder.findFirst({ where: { customerId: input.customerId, poNumber: { equals: input.poNumber.trim(), mode: "insensitive" } } });
    if (dup) throw new AppError("DUPLICATE_PO", `PO ${input.poNumber} already exists for this customer (received ${dup.dateReceived.toISOString().slice(0, 10)})`, { existingId: dup.id });
    const items = input.items.map((it, i) => ({
      lineNumber: i + 1, description: it.description, serviceTypeId: it.serviceTypeId, quantity: D(it.quantity), unitPrice: D(it.unitPrice), lineTotal: lineTotal(it.quantity, it.unitPrice),
    }));
    const totalValue = round2(sum(items.map((i) => i.lineTotal)));
    const dateReceived = dateOnly(input.dateReceived);
    const fx = await fxFields(totalValue, input.currency, dateReceived, tx);
    const po = await tx.purchaseOrder.create({
      data: {
        poNumber: input.poNumber.trim(), customerId: input.customerId, projectId: input.projectId, dateReceived,
        expiryDate: input.expiryDate ? dateOnly(input.expiryDate) : null, currency: input.currency, totalValue,
        exchangeRate: fx.exchangeRate, exchangeRateDate: fx.exchangeRateDate, totalValueBase: fx.base, notes: input.notes,
        items: { create: items },
      },
      include: { items: true },
    });
    await audit(tx, ctx, "po.create", "purchase_order", po.id, { after: po });
    return po;
  });
}

export async function setPoStatus(ctx: Ctx, id: string, status: "OPEN" | "CANCELLED" | "FULLY_INVOICED") {
  assertCan(ctx, "po.write");
  const before = await prisma.purchaseOrder.findUniqueOrThrow({ where: { id } });
  const po = await prisma.purchaseOrder.update({ where: { id }, data: { status } });
  await audit(null, ctx, "po.status", "purchase_order", id, { before: { status: before.status }, after: { status } });
  return po;
}

/** Automatic PO exception detection (brief §12). */
export async function poExceptions(ctx: Ctx) {
  assertCan(ctx, "po.read");
  const today = todayJm();
  const [completedNoPo, allocations, pos] = await Promise.all([
    prisma.workOrder.findMany({
      where: { deletedAt: null, poRequired: true, operationalStatus: { in: WORK_DONE }, poStatus: { in: ["AWAITING_PO", "PO_INSUFFICIENT"] } },
      include: { customer: { select: { name: true } }, site: { select: { siteCode: true } } }, orderBy: { actualCompletion: "asc" },
    }),
    prisma.workOrderPoAllocation.findMany({ where: { poItemId: { not: null } }, include: { poItem: true, workOrder: { select: { id: true, number: true, agreedRate: true, currency: true } }, purchaseOrder: { select: { id: true, poNumber: true } } } }),
    prisma.purchaseOrder.findMany({ where: { deletedAt: null, status: "OPEN" }, include: { allocations: { include: { workOrder: { select: { id: true, number: true, operationalStatus: true, financialStatus: true } } } }, invoices: true, customer: { select: { name: true } } } }),
  ]);
  const rateMismatches = allocations
    .filter((a) => a.workOrder.agreedRate && a.poItem && !D(a.poItem.unitPrice).equals(D(a.workOrder.agreedRate)))
    .map((a) => ({ workOrder: a.workOrder, purchaseOrder: a.purchaseOrder, poUnitPrice: a.poItem!.unitPrice.toFixed(2), agreedRate: D(a.workOrder.agreedRate).toFixed(2), difference: D(a.poItem!.unitPrice).minus(D(a.workOrder.agreedRate)).toFixed(2), currency: a.workOrder.currency }));
  const withBal = pos.map((p) => ({ ...p, balances: poBalances(p) }));
  const underfunded = withBal.filter((p) => p.balances.underfunded);
  const expiringOrExpired = withBal.filter((p) => p.expiryDate && p.expiryDate.getTime() - today.getTime() < 30 * 86400_000 && D(p.balances.remaining).gt(0));
  const uninvoicedItems = withBal.flatMap((p) => p.allocations
    .filter((a) => WORK_DONE.includes(a.workOrder.operationalStatus) && ["NOT_READY", "READY_FOR_INVOICING"].includes(a.workOrder.financialStatus))
    .map((a) => ({ poNumber: p.poNumber, purchaseOrderId: p.id, customer: p.customer.name, workOrder: a.workOrder, amount: a.amount.toFixed(2), currency: p.currency })));
  // Potential duplicates: same customer, same total and date within 7 days, different numbers.
  const duplicates: Array<{ a: string; b: string; aId: string; bId: string; reason: string }> = [];
  for (let i = 0; i < withBal.length; i++) for (let j = i + 1; j < withBal.length; j++) {
    const a = withBal[i], b = withBal[j];
    const normA = a.poNumber.replace(/[^A-Z0-9]/gi, "").toUpperCase(), normB = b.poNumber.replace(/[^A-Z0-9]/gi, "").toUpperCase();
    if (a.customerId === b.customerId && (normA === normB || (D(a.totalValue).equals(D(b.totalValue)) && a.currency === b.currency && Math.abs(a.dateReceived.getTime() - b.dateReceived.getTime()) <= 7 * 86400_000))) {
      duplicates.push({ a: a.poNumber, b: b.poNumber, aId: a.id, bId: b.id, reason: normA === normB ? "Same PO number (formatting differs)" : "Same value & currency within 7 days" });
    }
  }
  return { completedNoPo, rateMismatches, underfunded, expiringOrExpired, uninvoicedItems, duplicates };
}
