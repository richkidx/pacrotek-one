import type { Prisma } from "@prisma/client";
import { prisma, type Tx } from "../db";
import type { Ctx } from "../auth/context";
import { assertCan, can } from "../auth/context";
import { audit } from "../audit";
import { AppError, notFound } from "../errors";
import type { z } from "zod";
import type { expenseSchema } from "../validation";
import { D, sum } from "@/lib/money";
import { addDays, dateOnly } from "@/lib/dates";
import { fxFields, convert } from "./fx";
import { nextNumber } from "./numbering";
import { getSetting } from "./settings";
import { notifyRoles } from "./notifications";

function expenseScope(ctx: Ctx): Prisma.ExpenseWhereInput {
  if (can(ctx, "expenses.read_all")) return { deletedAt: null };
  assertCan(ctx, "expenses.submit");
  return { deletedAt: null, submittedById: ctx.userId };
}

export async function listExpenses(ctx: Ctx, f: { status?: string; projectId?: string; category?: string; flagged?: string; from?: string; to?: string } = {}) {
  return prisma.expense.findMany({
    where: {
      AND: [expenseScope(ctx),
        f.status ? { status: f.status as never } : {}, f.projectId ? { projectId: f.projectId } : {}, f.category ? { category: f.category as never } : {},
        f.flagged ? { OR: [{ isDuplicateSuspect: true }, { isUnusual: true }] } : {},
        f.from ? { expenseDate: { gte: dateOnly(f.from) } } : {}, f.to ? { expenseDate: { lte: dateOnly(f.to) } } : {},
      ],
    },
    include: { submittedBy: { select: { id: true, name: true } }, project: { select: { id: true, number: true, name: true } }, workOrder: { select: { id: true, number: true } }, vehicle: { select: { registration: true } } },
    orderBy: [{ expenseDate: "desc" }, { createdAt: "desc" }],
    take: 500,
  });
}

export async function getExpense(ctx: Ctx, id: string) {
  const e = await prisma.expense.findFirst({
    where: { AND: [expenseScope(ctx), { id }] },
    include: { submittedBy: { select: { id: true, name: true } }, employee: true, project: true, workOrder: true, vehicle: true, receipt: true, approvals: { include: { approver: { select: { name: true } } }, orderBy: { createdAt: "asc" } } },
  });
  if (!e) throw notFound("Expense");
  return e;
}

/** Duplicate suspicion: same submitter, category, amount & currency within ±1 day. */
export async function findDuplicateExpense(tx: Tx, e: { submittedById: string; category: string; amount: string; currency: string; expenseDate: Date; excludeId?: string }) {
  return tx.expense.findFirst({
    where: {
      submittedById: e.submittedById, category: e.category as never, amount: D(e.amount), currency: e.currency as never, deletedAt: null,
      expenseDate: { gte: addDays(e.expenseDate, -1), lte: addDays(e.expenseDate, 1) }, status: { not: "REJECTED" },
      ...(e.excludeId ? { NOT: { id: e.excludeId } } : {}),
    },
  });
}

/** Unusual: base amount > multiplier × 90-day category average (needs ≥5 samples). */
export async function isUnusualExpense(tx: Tx, category: string, amountBase: Prisma.Decimal, onDate: Date): Promise<string | null> {
  const multiplier = D(await getSetting<string>("expense.unusual_multiplier", tx));
  const hist = await tx.expense.findMany({ where: { category: category as never, status: { in: ["APPROVED", "PAID"] }, expenseDate: { gte: addDays(onDate, -90), lte: onDate } }, select: { amountBase: true } });
  if (hist.length < 5) return null;
  const avg = sum(hist.map((h) => h.amountBase)).div(hist.length);
  return amountBase.gt(avg.times(multiplier)) ? `Amount is more than ${multiplier}× the 90-day ${category.toLowerCase()} average (J$${avg.toFixed(2)})` : null;
}

export async function submitExpense(ctx: Ctx, input: z.infer<typeof expenseSchema>) {
  assertCan(ctx, "expenses.submit");
  return prisma.$transaction(async (tx) => {
    const expenseDate = dateOnly(input.expenseDate);
    if (expenseDate > addDays(new Date(), 1)) throw new AppError("VALIDATION", "Expense date cannot be in the future");
    if (input.workOrderId) {
      const wo = await tx.workOrder.findUnique({ where: { id: input.workOrderId } });
      if (!wo) throw new AppError("VALIDATION", "Work order not found");
      if (input.projectId && wo.projectId && wo.projectId !== input.projectId) throw new AppError("VALIDATION", "Work order belongs to a different project");
      input.projectId = input.projectId ?? wo.projectId;
    }
    const fx = await fxFields(input.amount, input.currency, expenseDate, tx);
    const dup = await findDuplicateExpense(tx, { submittedById: ctx.userId, category: input.category, amount: input.amount, currency: input.currency, expenseDate });
    const unusual = await isUnusualExpense(tx, input.category, fx.base, expenseDate);
    const threshold = D(await getSetting<string>("expense.approval_threshold_jmd", tx));
    const high = fx.base.gte(threshold);
    const number = await nextNumber(tx, "EXP", { year: expenseDate.getUTCFullYear() });
    const e = await tx.expense.create({
      data: {
        number, expenseDate, category: input.category, description: input.description, amount: D(input.amount), currency: input.currency,
        exchangeRate: fx.exchangeRate, exchangeRateDate: fx.exchangeRateDate, amountBase: fx.base, paymentMethod: input.paymentMethod, vendor: input.vendor,
        status: "SUBMITTED", submittedById: ctx.userId, employeeId: input.employeeId ?? ctx.employeeId, projectId: input.projectId, workOrderId: input.workOrderId,
        vehicleId: input.vehicleId, receiptDocumentId: input.receiptDocumentId,
        isDuplicateSuspect: !!dup, duplicateOfId: dup?.id ?? null, isUnusual: !!unusual,
        flagReason: [dup ? `Possible duplicate of ${dup.number}` : null, unusual].filter(Boolean).join("; ") || null,
        requiresManagementApproval: high,
      },
    });
    await audit(tx, ctx, "expense.submit", "expense", e.id, { after: e });
    if (high && (await getSetting<boolean>("automation.expense_threshold_notify", tx))) {
      await notifyRoles(["MANAGING_DIRECTOR", "FINANCE_OFFICER"], { type: "EXPENSE_THRESHOLD", title: `${number} requires management approval`, body: `${input.currency} ${input.amount} – ${input.description}`, link: `/expenses/${e.id}`, severity: "MEDIUM", dedupeKey: `exp-high:${e.id}` }, tx);
    }
    return e;
  });
}

export async function decideExpense(ctx: Ctx, id: string, decision: "APPROVED" | "REJECTED", comment?: string | null) {
  assertCan(ctx, "expenses.approve");
  return prisma.$transaction(async (tx) => {
    const e = await tx.expense.findFirst({ where: { id, deletedAt: null } });
    if (!e) throw notFound("Expense");
    if (e.status !== "SUBMITTED") throw new AppError("CONFLICT", `Expense is already ${e.status.toLowerCase()}`);
    if (e.submittedById === ctx.userId) throw new AppError("SELF_APPROVAL", "You cannot approve your own expense");
    if (decision === "APPROVED" && e.requiresManagementApproval && !can(ctx, "expenses.approve_high")) {
      throw new AppError("FORBIDDEN", "This expense exceeds the approval threshold and requires management approval");
    }
    if (decision === "REJECTED" && !comment) throw new AppError("VALIDATION", "Give a reason when rejecting an expense");
    await tx.expenseApproval.create({ data: { expenseId: id, approverId: ctx.userId, decision, comment } });
    const updated = await tx.expense.update({ where: { id }, data: { status: decision } });
    await audit(tx, ctx, `expense.${decision.toLowerCase()}`, "expense", id, { before: { status: e.status }, after: { status: decision }, reason: comment ?? undefined });
    if (decision === "APPROVED" && e.projectId) await checkBudget(tx, e.projectId);
    return updated;
  });
}

export async function markExpensePaid(ctx: Ctx, id: string) {
  assertCan(ctx, "payments.write");
  const e = await prisma.expense.findUniqueOrThrow({ where: { id } });
  if (e.status !== "APPROVED") throw new AppError("CONFLICT", "Only approved expenses can be marked paid");
  const u = await prisma.expense.update({ where: { id }, data: { status: "PAID" } });
  await audit(null, ctx, "expense.paid", "expense", id, { before: { status: e.status }, after: { status: "PAID" } });
  return u;
}

/** Automation 13: alert when approved project costs exceed the estimated budget. */
export async function checkBudget(tx: Tx, projectId: string) {
  const p = await tx.project.findUnique({ where: { id: projectId } });
  if (!p?.estimatedBudget || !(await getSetting<boolean>("automation.budget_overrun_alert", tx))) return null;
  const spent = sum((await tx.expense.findMany({ where: { projectId, status: { in: ["APPROVED", "PAID"] }, deletedAt: null }, select: { amountBase: true } })).map((e) => e.amountBase));
  const budgetBase = await convert(p.estimatedBudget, p.currency, "JMD", new Date(), tx);
  if (spent.gt(budgetBase)) {
    await notifyRoles(["MANAGING_DIRECTOR", "OPERATIONS_MANAGER"], {
      type: "BUDGET_OVERRUN", title: `${p.number} is over budget`, body: `Approved costs J$${spent.toFixed(2)} exceed budget J$${budgetBase.toFixed(2)}`,
      link: `/projects/${p.id}`, severity: "HIGH", dedupeKey: `budget:${p.id}:${new Date().toISOString().slice(0, 7)}`,
    }, tx);
    return true;
  }
  return false;
}
