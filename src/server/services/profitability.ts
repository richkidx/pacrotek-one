/**
 * Profitability engine (management accounting, NOT audited statements).
 *
 * Definitions (all in JMD base currency, each record converted at its own stored rate):
 *  - Invoiced revenue   = Σ net line amounts (excl. GCT) of issued / part-paid / paid invoices,
 *                         credit notes negative. Void & draft invoices excluded.
 *  - Unbilled revenue   = Σ agreed-rate value of work orders whose field work is complete but
 *                         which are not yet invoiced (completed-but-unbilled).
 *  - Revenue            = Invoiced revenue + Unbilled revenue.
 *  - Direct cost        = Σ approved/paid expenses linked to the project / work order.
 *  - Gross profit       = Revenue − Direct cost.   Margin = Gross profit ÷ Revenue.
 *  - Received           = Σ verified payment allocations (at the payment's rate).
 */
import { prisma } from "../db";
import { D, marginPct, round2, toBase } from "@/lib/money";
import type { Prisma } from "@prisma/client";
import { WORK_DONE } from "./workflow";
import { dateOnly } from "@/lib/dates";
import { OVERHEAD_CATEGORIES } from "@/lib/constants";

export type GroupBy = "project" | "customer" | "service" | "month";

export interface ProfitFilter { from?: Date; to?: Date; customerId?: string; projectId?: string; projectIds?: string[] }

export interface ProfitRow {
  key: string; label: string; sublabel?: string;
  invoicedRevenue: string; unbilledRevenue: string; revenue: string; directCost: string; grossProfit: string;
  marginPct: number | null; received: string;
}

type Acc = { label: string; sublabel?: string; inv: Prisma.Decimal; unb: Prisma.Decimal; cost: Prisma.Decimal; rec: Prisma.Decimal };

function dateRange(field: string, f: ProfitFilter) {
  if (!f.from && !f.to) return {};
  return { [field]: { ...(f.from ? { gte: f.from } : {}), ...(f.to ? { lte: f.to } : {}) } };
}

export async function loadProfitData(f: ProfitFilter) {
  const projectFilter = f.projectIds ? { in: f.projectIds } : f.projectId;
  const [items, unbilled, expenses, allocs, projects, services] = await Promise.all([
    prisma.invoiceItem.findMany({
      where: {
        invoice: {
          status: { in: ["ISSUED", "PARTIALLY_PAID", "PAID"] }, ...dateRange("invoiceDate", f),
          ...(f.customerId ? { customerId: f.customerId } : {}), ...(projectFilter ? { projectId: projectFilter } : {}),
        },
      },
      select: {
        lineTotal: true,
        invoice: { select: { exchangeRate: true, customerId: true, projectId: true, invoiceDate: true, customer: { select: { name: true } } } },
        workOrder: { select: { serviceTypeId: true } },
      },
    }),
    prisma.workOrder.findMany({
      where: {
        deletedAt: null, operationalStatus: { in: WORK_DONE }, financialStatus: { in: ["NOT_READY", "READY_FOR_INVOICING"] },
        agreedRateBase: { not: null }, ...dateRange("actualCompletion", f),
        ...(f.customerId ? { customerId: f.customerId } : {}), ...(projectFilter ? { projectId: projectFilter } : {}),
      },
      select: { agreedRateBase: true, customerId: true, projectId: true, serviceTypeId: true, actualCompletion: true, customer: { select: { name: true } } },
    }),
    prisma.expense.findMany({
      where: {
        deletedAt: null, status: { in: ["APPROVED", "PAID"] }, ...dateRange("expenseDate", f),
        ...(f.customerId ? { OR: [{ project: { customerId: f.customerId } }, { workOrder: { customerId: f.customerId } }] } : {}),
        ...(projectFilter ? { projectId: projectFilter } : {}),
      },
      select: {
        amountBase: true, category: true, projectId: true, workOrderId: true, expenseDate: true,
        project: { select: { customerId: true, serviceTypeId: true, customer: { select: { name: true } } } },
        workOrder: { select: { customerId: true, serviceTypeId: true, customer: { select: { name: true } } } },
      },
    }),
    prisma.paymentAllocation.findMany({
      where: {
        payment: { status: "VERIFIED", ...dateRange("paymentDate", f) },
        invoice: { ...(f.customerId ? { customerId: f.customerId } : {}), ...(projectFilter ? { projectId: projectFilter } : {}) },
      },
      select: { amount: true, payment: { select: { exchangeRate: true, paymentDate: true } }, invoice: { select: { customerId: true, projectId: true, customer: { select: { name: true } } } } },
    }),
    prisma.project.findMany({ select: { id: true, number: true, name: true, serviceTypeId: true, customer: { select: { name: true } } } }),
    prisma.serviceType.findMany({ select: { id: true, name: true } }),
  ]);
  return { items, unbilled, expenses, allocs, projects, services };
}

export async function profitability(groupBy: GroupBy, f: ProfitFilter = {}): Promise<ProfitRow[]> {
  const data = await loadProfitData(f);
  const proj = new Map(data.projects.map((p) => [p.id, p]));
  const svc = new Map(data.services.map((s) => [s.id, s.name]));
  const acc = new Map<string, Acc>();
  const get = (key: string, label: string, sublabel?: string) => {
    let a = acc.get(key);
    if (!a) acc.set(key, (a = { label, sublabel, inv: D(0), unb: D(0), cost: D(0), rec: D(0) }));
    return a;
  };
  const keyFor = (r: { projectId?: string | null; customerId?: string | null; customerName?: string; serviceTypeId?: string | null; date?: Date | null }): [string, string, string?] | null => {
    switch (groupBy) {
      case "project": {
        if (!r.projectId) return ["__none", "Work orders without a project"];
        const p = proj.get(r.projectId);
        return [r.projectId, p ? `${p.number} · ${p.name}` : r.projectId, p?.customer.name];
      }
      case "customer": return r.customerId ? [r.customerId, r.customerName ?? r.customerId] : ["__none", "No customer"];
      case "service": {
        const sid = r.serviceTypeId ?? (r.projectId ? proj.get(r.projectId)?.serviceTypeId : null);
        return sid ? [sid, svc.get(sid) ?? sid] : ["__none", "Project costs not linked to a service"];
      }
      case "month": return r.date ? [r.date.toISOString().slice(0, 7), r.date.toISOString().slice(0, 7)] : null;
    }
  };
  for (const it of data.items) {
    const k = keyFor({ projectId: it.invoice.projectId, customerId: it.invoice.customerId, customerName: it.invoice.customer.name, serviceTypeId: it.workOrder?.serviceTypeId, date: it.invoice.invoiceDate });
    if (k) { const a = get(...k); a.inv = a.inv.plus(toBase(it.lineTotal, it.invoice.exchangeRate)); }
  }
  for (const w of data.unbilled) {
    const k = keyFor({ projectId: w.projectId, customerId: w.customerId, customerName: w.customer.name, serviceTypeId: w.serviceTypeId, date: w.actualCompletion });
    if (k) { const a = get(...k); a.unb = a.unb.plus(D(w.agreedRateBase)); }
  }
  for (const e of data.expenses) {
    // Overheads (not linked to a project or work order) are not direct costs; they are
    // reported separately in net operating profit.
    if (!e.projectId && !e.workOrderId) continue;
    const customerId = e.workOrder?.customerId ?? e.project?.customerId ?? null;
    const k = keyFor({ projectId: e.projectId, customerId, customerName: e.workOrder?.customer.name ?? e.project?.customer.name, serviceTypeId: e.workOrder?.serviceTypeId ?? e.project?.serviceTypeId, date: e.expenseDate });
    if (k) { const a = get(...k); a.cost = a.cost.plus(D(e.amountBase)); }
  }
  for (const p of data.allocs) {
    const k = keyFor({ projectId: p.invoice.projectId, customerId: p.invoice.customerId, customerName: p.invoice.customer.name, date: p.payment.paymentDate });
    if (k) { const a = get(...k); a.rec = a.rec.plus(toBase(p.amount, p.payment.exchangeRate)); }
  }
  return [...acc.entries()].map(([key, a]) => {
    const revenue = round2(a.inv.plus(a.unb));
    const gp = revenue.minus(a.cost);
    return {
      key, label: a.label, sublabel: a.sublabel, invoicedRevenue: round2(a.inv).toFixed(2), unbilledRevenue: round2(a.unb).toFixed(2),
      revenue: revenue.toFixed(2), directCost: round2(a.cost).toFixed(2), grossProfit: round2(gp).toFixed(2), marginPct: marginPct(gp, revenue), received: round2(a.rec).toFixed(2),
    };
  }).sort((x, y) => (groupBy === "month" ? x.key.localeCompare(y.key) : D(y.revenue).cmp(D(x.revenue))));
}

/** Per-project profitability including budget and contract metrics. */
export async function projectProfitability(projectIds?: string[]) {
  const rows = await profitability("project", projectIds ? { projectIds } : {});
  const projects = await prisma.project.findMany({ where: projectIds ? { id: { in: projectIds } } : { deletedAt: null }, include: { customer: { select: { name: true } } } });
  const rates = await prisma.exchangeRate.findMany({ orderBy: { effectiveDate: "desc" } });
  const latest = (c: string) => (c === "JMD" ? D(1) : D(rates.find((r) => r.fromCurrency === c)?.rate ?? 0));
  return projects.map((p) => {
    const r = rows.find((x) => x.key === p.id);
    const budgetBase = p.estimatedBudget ? toBase(p.estimatedBudget, latest(p.currency)) : null;
    const cost = D(r?.directCost ?? 0);
    return {
      projectId: p.id, number: p.number, name: p.name, customer: p.customer.name, status: p.status,
      contractValueBase: p.contractValue ? toBase(p.contractValue, latest(p.currency)).toFixed(2) : null,
      budgetBase: budgetBase?.toFixed(2) ?? null,
      budgetUsedPct: budgetBase && !budgetBase.isZero() ? cost.div(budgetBase).times(100).toDecimalPlaces(1).toNumber() : null,
      overBudget: budgetBase ? cost.gt(budgetBase) : false,
      invoicedRevenue: r?.invoicedRevenue ?? "0.00", unbilledRevenue: r?.unbilledRevenue ?? "0.00", revenue: r?.revenue ?? "0.00",
      directCost: cost.toFixed(2), grossProfit: r?.grossProfit ?? "0.00", marginPct: r?.marginPct ?? null, received: r?.received ?? "0.00",
    };
  });
}

/** Overhead = approved expenses with no project/work order in overhead categories or unassigned. */
export function isOverhead(e: { projectId: string | null; category: string }) {
  return !e.projectId || OVERHEAD_CATEGORIES.includes(e.category);
}

export const _internal = { dateOnly };
