import { prisma } from "../db";
import type { Ctx } from "../auth/context";
import { assertCan, can } from "../auth/context";
import { D, round2, sum, toBase, marginPct, fromBase, type CurrencyCode } from "@/lib/money";
import { addDays, addMonths, startOfMonth, todayJm, rangesOverlap } from "@/lib/dates";
import { profitability } from "./profitability";
import { agingSummary } from "./invoices";
import { WORK_DONE, ACTIVE_WORK } from "./workflow";
import { getRateToBase } from "./fx";
import { poBalances } from "./purchase-orders";

export interface DashboardFilter { month?: string; customerId?: string; projectId?: string; currency?: CurrencyCode }

/**
 * Executive dashboard. Every figure is computed from database records with
 * decimal arithmetic in JMD, then optionally converted to the display currency
 * at the latest rate (a presentation convenience, labelled as such).
 */
export async function executiveDashboard(ctx: Ctx, f: DashboardFilter = {}) {
  assertCan(ctx, "dashboard.view");
  const canFinance = can(ctx, "finance.view");
  const today = todayJm();
  const monthStart = f.month ? new Date(`${f.month}-01T00:00:00Z`) : startOfMonth(today);
  const monthEnd = addDays(addMonths(monthStart, 1), -1);
  const yearStart = new Date(Date.UTC(monthStart.getUTCFullYear(), 0, 1));
  const display: CurrencyCode = f.currency ?? "JMD";
  const dispRate = display === "JMD" ? D(1) : (await getRateToBase(display, today)).rate;
  const conv = (base: string | number | ReturnType<typeof D>) => fromBase(D(base), dispRate).toFixed(2);
  const scope = { customerId: f.customerId, projectId: f.projectId };
  const woScope = { deletedAt: null, ...(f.customerId ? { customerId: f.customerId } : {}), ...(f.projectId ? { projectId: f.projectId } : {}) };

  // ── operations (visible to all dashboard users) ──
  const [activeProjects, completedProjects, teams, vehicles, upcomingWos, upcomingProjects, criticalIncidents, woActive, projectsForChart] = await Promise.all([
    prisma.project.count({ where: { deletedAt: null, status: "ACTIVE", ...(f.customerId ? { customerId: f.customerId } : {}) } }),
    prisma.project.count({ where: { deletedAt: null, status: "COMPLETED", ...(f.customerId ? { customerId: f.customerId } : {}) } }),
    prisma.team.findMany({ where: { isActive: true }, include: { assignments: { where: { isActive: true, startDate: { lte: addDays(today, 0) }, endDate: { gte: addDays(today, -30) } }, include: { workOrder: { select: { operationalStatus: true } } } } } }),
    prisma.vehicle.findMany({ select: { id: true, status: true } }),
    prisma.workOrder.findMany({ where: { ...woScope, scheduledDate: { gte: today, lte: addDays(today, 14) }, operationalStatus: { in: ACTIVE_WORK } }, include: { site: { select: { siteCode: true } }, customer: { select: { name: true } } }, orderBy: { scheduledDate: "asc" }, take: 10 }),
    prisma.project.findMany({ where: { deletedAt: null, status: { in: ["ACTIVE", "PLANNED"] }, expectedEndDate: { gte: today, lte: addDays(today, 30) } }, select: { id: true, number: true, name: true, expectedEndDate: true }, orderBy: { expectedEndDate: "asc" } }),
    prisma.incident.count({ where: { status: { not: "CLOSED" }, severity: { in: ["HIGH", "CRITICAL"] } } }),
    prisma.workOrder.count({ where: { ...woScope, operationalStatus: { in: ACTIVE_WORK } } }),
    prisma.project.findMany({ where: { deletedAt: null, status: { in: ["ACTIVE", "PLANNED", "ON_HOLD"] }, ...(f.customerId ? { customerId: f.customerId } : {}) }, select: { id: true, number: true, name: true, progressPercent: true }, orderBy: { number: "asc" }, take: 12 }),
  ]);
  const busyToday = (t: (typeof teams)[number]) => t.assignments.some((a) => rangesOverlap(a.startDate, a.endDate, today, today) && !["FIELD_WORK_COMPLETED", "REPORT_SUBMITTED", "QA_REVIEW", "CLOSED", "CANCELLED"].includes(a.workOrder?.operationalStatus ?? "IN_PROGRESS"));
  const availableTeams = teams.filter((t) => !busyToday(t)).length;
  const utilisation = teams.map((t) => {
    const windowStart = addDays(today, -29);
    let days = 0;
    for (let d = 0; d < 30; d++) {
      const day = addDays(windowStart, d);
      if (t.assignments.some((a) => rangesOverlap(a.startDate, a.endDate, day, day))) days++;
    }
    return { team: t.name, utilisationPct: Math.round((days / 30) * 100) };
  });
  const ops = {
    activeProjects, completedProjects, activeWorkOrders: woActive, availableTeams, totalTeams: teams.length,
    vehiclesAvailable: vehicles.filter((v) => v.status === "AVAILABLE").length, totalVehicles: vehicles.length,
    criticalSafetyIssues: criticalIncidents,
    upcoming: [
      ...upcomingWos.map((w) => ({ kind: "Work order", id: w.id, href: `/work-orders/${w.id}`, label: `${w.number} · ${w.site?.siteCode ?? ""} · ${w.customer.name}`, date: w.scheduledDate })),
      ...upcomingProjects.map((p) => ({ kind: "Project due", id: p.id, href: `/projects/${p.id}`, label: `${p.number} · ${p.name}`, date: p.expectedEndDate })),
    ].sort((a, b) => (a.date?.getTime() ?? 0) - (b.date?.getTime() ?? 0)).slice(0, 10),
    utilisation, projectCompletion: projectsForChart.map((p) => ({ name: p.number, progress: p.progressPercent, id: p.id })),
  };
  if (!canFinance) return { finance: null, ops, displayCurrency: display, month: monthStart.toISOString().slice(0, 7) };

  // ── finance ──
  const monthRows = await profitability("month", { from: addMonths(monthStart, -11), to: monthEnd, ...scope });
  const allExpenses = await prisma.expense.findMany({
    where: { deletedAt: null, status: { in: ["APPROVED", "PAID"] }, expenseDate: { gte: addMonths(monthStart, -11), lte: monthEnd }, ...(f.projectId ? { projectId: f.projectId } : {}), ...(f.customerId ? { OR: [{ project: { customerId: f.customerId } }, { workOrder: { customerId: f.customerId } }] } : {}) },
    select: { amountBase: true, expenseDate: true, projectId: true, category: true },
  });
  const series = Array.from({ length: 12 }, (_, i) => {
    const m = addMonths(monthStart, i - 11).toISOString().slice(0, 7);
    const row = monthRows.find((r) => r.key === m);
    const exps = allExpenses.filter((e) => e.expenseDate.toISOString().slice(0, 7) === m);
    const revenue = D(row?.invoicedRevenue ?? 0);
    const expenses = sum(exps.map((e) => e.amountBase));
    return { month: m, revenue: Number(conv(revenue)), expenses: Number(conv(expenses)), profit: Number(conv(revenue.minus(expenses))) };
  });
  const thisMonth = monthStart.toISOString().slice(0, 7);
  const mRev = D(monthRows.find((r) => r.key === thisMonth)?.invoicedRevenue ?? 0);
  const mExps = allExpenses.filter((e) => e.expenseDate.toISOString().slice(0, 7) === thisMonth);
  const mExp = sum(mExps.map((e) => e.amountBase));
  const mDirect = sum(mExps.filter((e) => e.projectId).map((e) => e.amountBase));
  const yearRows = monthRows.filter((r) => r.key >= yearStart.toISOString().slice(0, 7));
  const annualRevenue = sum(yearRows.map((r) => r.invoicedRevenue));

  const [openInvoices, aging, pos, unbilled, byCustomer, byService, ytdCustomers] = await Promise.all([
    prisma.invoice.findMany({ where: { status: { in: ["ISSUED", "PARTIALLY_PAID"] }, balance: { gt: 0 }, ...(f.customerId ? { customerId: f.customerId } : {}), ...(f.projectId ? { projectId: f.projectId } : {}) }, select: { balance: true, exchangeRate: true, dueDate: true } }),
    agingSummary(ctx),
    prisma.purchaseOrder.findMany({ where: { deletedAt: null, status: "OPEN", ...(f.customerId ? { customerId: f.customerId } : {}), ...(f.projectId ? { projectId: f.projectId } : {}) }, include: { allocations: true, invoices: true } }),
    prisma.workOrder.findMany({ where: { ...woScope, operationalStatus: { in: WORK_DONE }, financialStatus: { in: ["NOT_READY", "READY_FOR_INVOICING"] } }, select: { agreedRateBase: true } }),
    profitability("customer", { from: yearStart, to: monthEnd, ...scope }),
    profitability("service", { from: yearStart, to: monthEnd, ...scope }),
    null,
  ]);
  void ytdCustomers;
  const receivables = sum(openInvoices.map((i) => toBase(i.balance, i.exchangeRate)));
  const overdue = openInvoices.filter((i) => i.dueDate < today);
  const overdueAmt = sum(overdue.map((i) => toBase(i.balance, i.exchangeRate)));
  const poOutstanding = sum(pos.map((p) => toBase(poBalances(p).remaining, p.exchangeRate)));
  const unbilledAmt = sum(unbilled.map((w) => D(w.agreedRateBase)));

  // Cash-flow forecast (6 months): inflow = open receivables by due month (overdue → current month);
  // outflow = average of last 3 months' approved expenses. A forecast, not a commitment.
  const last3 = series.slice(-3);
  const avgOut = last3.reduce((s, r) => s + r.expenses, 0) / Math.max(1, last3.length);
  let cumulative = 0;
  const cashflow = Array.from({ length: 6 }, (_, i) => {
    const m = addMonths(startOfMonth(today), i).toISOString().slice(0, 7);
    const inflowBase = sum(openInvoices.filter((inv) => (inv.dueDate < startOfMonth(today) ? startOfMonth(today) : inv.dueDate).toISOString().slice(0, 7) === m).map((inv) => toBase(inv.balance, inv.exchangeRate)));
    const inflow = Number(conv(inflowBase));
    cumulative += inflow - avgOut;
    return { month: m, inflow, outflow: Math.round(avgOut * 100) / 100, net: Math.round((inflow - avgOut) * 100) / 100, cumulative: Math.round(cumulative * 100) / 100 };
  });

  const finance = {
    monthlyRevenue: conv(mRev), annualRevenue: conv(annualRevenue), monthlyExpenses: conv(mExp),
    grossProfit: conv(mRev.minus(mDirect)), netOperatingProfit: conv(mRev.minus(mExp)),
    grossMarginPct: marginPct(mRev.minus(mDirect), mRev), netMarginPct: marginPct(mRev.minus(mExp), mRev),
    receivables: conv(receivables), overdueCount: overdue.length, overdueAmount: conv(overdueAmt),
    poOutstanding: conv(poOutstanding), poOpenCount: pos.length, unbilled: conv(unbilledAmt), unbilledCount: unbilled.length,
    series, cashflow,
    aging: aging.map((a) => ({ ...a, amount: Number(conv(a.amountBase)) })),
    revenueByCustomer: byCustomer.filter((r) => r.key !== "__none").map((r) => ({ name: r.label, id: r.key, revenue: Number(conv(r.revenue)), profit: Number(conv(r.grossProfit)), margin: r.marginPct })),
    profitByService: byService.map((r) => ({ name: r.label, revenue: Number(conv(r.revenue)), profit: Number(conv(r.grossProfit)), margin: r.marginPct })),
  };
  return { finance, ops, displayCurrency: display, month: thisMonth };
}

export const _r = round2;
