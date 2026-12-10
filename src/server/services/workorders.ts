import { Prisma, type WorkOrderOpStatus, type AcceptanceStatus } from "@prisma/client";
import { prisma, type Tx } from "../db";
import type { Ctx } from "../auth/context";
import { assertCan, can } from "../auth/context";
import { audit } from "../audit";
import { AppError, notFound } from "../errors";
import type { z } from "zod";
import type { workOrderSchema, transitionSchema, assignSchema, allocationSchema } from "../validation";
import { nextNumber } from "./numbering";
import { fxFields } from "./fx";
import { D, round2, sum, type CurrencyCode } from "@/lib/money";
import { dateOnly, rangesOverlap } from "@/lib/dates";
import {
  canTransitionOp, isFieldTransition, ACCEPTANCE_TRANSITIONS, acceptanceGuard, closeGuard, derivePoStatus,
  deriveFinancialStatus, billingRequirements, WORK_DONE, displayStatus,
} from "./workflow";
import { notifyRoles, notifyUsers } from "./notifications";
import { getSetting } from "./settings";
import { consumeApproval } from "./approvals";

const FINANCIAL_FIELDS = ["agreedRate", "agreedRateBase", "contractorRate", "estimatedCost", "exchangeRate"] as const;

/** Row-level scoping: field roles see only work orders of teams they belong to; portal users their own company. */
export function workOrderScope(ctx: Ctx): Prisma.WorkOrderWhereInput {
  if (can(ctx, "workorders.read_all")) return {};
  if (can(ctx, "portal.view") && ctx.customerId) return { customerId: ctx.customerId };
  if (can(ctx, "workorders.read_own") && ctx.employeeId) return { team: { members: { some: { employeeId: ctx.employeeId } } } };
  throw new AppError("FORBIDDEN", "You do not have access to work orders");
}

/** Strip rates and costs for users without rates.view (enforced server-side, not just hidden in UI). */
export function redactWorkOrder<T extends Record<string, unknown>>(ctx: Ctx, wo: T): T {
  if (can(ctx, "rates.view")) return wo;
  const copy: Record<string, unknown> = { ...wo };
  for (const f of FINANCIAL_FIELDS) if (f in copy) copy[f] = null;
  copy.ratesRedacted = true;
  return copy as T;
}

export async function listWorkOrders(ctx: Ctx, f: {
  q?: string; customerId?: string; projectId?: string; status?: string; financialStatus?: string; poStatus?: string;
  acceptanceStatus?: string; parish?: string; teamId?: string; view?: string;
} = {}) {
  const where: Prisma.WorkOrderWhereInput = {
    AND: [
      workOrderScope(ctx), { deletedAt: null },
      f.customerId ? { customerId: f.customerId } : {}, f.projectId ? { projectId: f.projectId } : {},
      f.status ? { operationalStatus: f.status as WorkOrderOpStatus } : {},
      f.financialStatus ? { financialStatus: f.financialStatus as never } : {},
      f.poStatus ? { poStatus: f.poStatus as never } : {},
      f.acceptanceStatus ? { acceptanceStatus: f.acceptanceStatus as never } : {},
      f.parish ? { parish: f.parish as never } : {}, f.teamId ? { teamId: f.teamId } : {},
      f.q ? { OR: [{ number: { contains: f.q, mode: "insensitive" } }, { scope: { contains: f.q, mode: "insensitive" } }, { site: { siteCode: { contains: f.q, mode: "insensitive" } } }] } : {},
      // drill-down views
      f.view === "unbilled" ? { operationalStatus: { in: WORK_DONE }, financialStatus: { in: ["NOT_READY", "READY_FOR_INVOICING"] } } : {},
      f.view === "no_po" ? { operationalStatus: { in: WORK_DONE }, poStatus: { in: ["AWAITING_PO", "PO_INSUFFICIENT"] } } : {},
      f.view === "awaiting_po" ? { poStatus: "AWAITING_PO", operationalStatus: { notIn: ["CANCELLED", "CLOSED"] } } : {},
      f.view === "active" ? { operationalStatus: { in: ["APPROVED", "SCHEDULED", "ASSIGNED", "IN_PROGRESS", "ON_HOLD"] } } : {},
    ],
  };
  const rows = await prisma.workOrder.findMany({
    where,
    include: {
      customer: { select: { id: true, name: true } }, project: { select: { id: true, number: true, name: true } },
      site: { select: { id: true, siteCode: true, name: true } }, serviceType: { select: { name: true, code: true } },
      team: { select: { id: true, name: true } },
    },
    orderBy: { createdAt: "desc" },
    take: 500,
  });
  return rows.map((r) => redactWorkOrder(ctx, { ...r, display: displayStatus(r) }));
}

export async function getWorkOrder(ctx: Ctx, id: string) {
  const wo = await prisma.workOrder.findFirst({
    where: { AND: [workOrderScope(ctx), { id, deletedAt: null }] },
    include: {
      customer: true, project: true, site: true, serviceType: true, vehicle: true,
      team: { include: { members: { include: { employee: true } }, leader: true } },
      rateCardVersion: { include: { rateCard: true } },
      statusHistory: { include: { changedBy: { select: { name: true } } }, orderBy: { createdAt: "desc" } },
      poAllocations: { include: { purchaseOrder: true, poItem: true } },
      invoiceAllocations: { include: { invoice: true } },
      expenses: { where: { deletedAt: null }, orderBy: { expenseDate: "desc" } },
      teamAssignments: { where: { isActive: true }, include: { team: true } },
    },
  });
  if (!wo) throw notFound("Work order");
  const finance = can(ctx, "rates.view");
  const actualCostBase = sum(wo.expenses.filter((e) => ["APPROVED", "PAID"].includes(e.status)).map((e) => e.amountBase));
  return redactWorkOrder(ctx, {
    ...wo,
    display: displayStatus(wo),
    billingMissing: billingRequirements(wo),
    actualCostBase: finance ? actualCostBase.toFixed(2) : null,
    poAllocations: finance ? wo.poAllocations : wo.poAllocations.map((a) => ({ ...a, amount: null })),
    invoiceAllocations: can(ctx, "invoices.read") ? wo.invoiceAllocations : [],
    expenses: can(ctx, "expenses.read_all") ? wo.expenses : [],
  });
}

async function woFinancials(tx: Tx, input: { agreedRate?: string | null; currency?: CurrencyCode }, onDate: Date) {
  if (!input.agreedRate) return { agreedRate: null, agreedRateBase: null, exchangeRate: null, exchangeRateDate: null };
  const fx = await fxFields(input.agreedRate, input.currency ?? "JMD", onDate, tx);
  return { agreedRate: D(input.agreedRate), agreedRateBase: fx.base, exchangeRate: fx.exchangeRate, exchangeRateDate: fx.exchangeRateDate };
}

export async function createWorkOrder(ctx: Ctx, input: z.infer<typeof workOrderSchema>) {
  assertCan(ctx, "workorders.write");
  return prisma.$transaction(async (tx) => {
    const customer = await tx.customer.findFirst({ where: { id: input.customerId, deletedAt: null } });
    if (!customer) throw new AppError("VALIDATION", "Customer not found");
    if (input.projectId) {
      const p = await tx.project.findFirst({ where: { id: input.projectId, deletedAt: null } });
      if (!p || p.customerId !== input.customerId) throw new AppError("VALIDATION", "Project does not belong to this customer");
    }
    let site = null;
    if (input.siteId) {
      site = await tx.site.findFirst({ where: { id: input.siteId, deletedAt: null } });
      if (!site) throw new AppError("VALIDATION", "Site not found");
      if (input.projectId) await tx.projectSite.upsert({ where: { projectId_siteId: { projectId: input.projectId, siteId: site.id } }, create: { projectId: input.projectId, siteId: site.id }, update: {} });
    }
    const number = await nextNumber(tx, "WO", { year: new Date().getUTCFullYear() });
    const fin = await woFinancials(tx, input, new Date());
    const wo = await tx.workOrder.create({
      data: {
        number, customerId: input.customerId, projectId: input.projectId, siteId: input.siteId, serviceTypeId: input.serviceTypeId,
        scope: input.scope, parish: (input.parish ?? site?.parish ?? null) as never, latitude: site?.latitude, longitude: site?.longitude,
        bands: input.bands, sectors: input.sectors, poRequired: input.poRequired, poStatus: input.poRequired ? "AWAITING_PO" : "NOT_REQUIRED",
        scheduledDate: input.scheduledDate ? dateOnly(input.scheduledDate) : null,
        scheduledEndDate: input.scheduledEndDate ? dateOnly(input.scheduledEndDate) : null,
        currency: input.currency, ...fin, rateCardVersionId: input.rateCardVersionId,
        contractorRate: input.contractorRate ? D(input.contractorRate) : null, contractorRateCurrency: input.contractorRateCurrency ?? null,
        estimatedCost: input.estimatedCost ? D(input.estimatedCost) : null, equipmentNotes: input.equipmentNotes, fieldNotes: input.fieldNotes,
        createdById: ctx.userId,
      },
    });
    await tx.workOrderStatusHistory.create({ data: { workOrderId: wo.id, track: "OPERATIONAL", toStatus: "REQUESTED", changedById: ctx.userId, reason: "Created" } });
    await audit(tx, ctx, "workorder.create", "work_order", wo.id, { after: wo });
    return wo;
  });
}

export async function updateWorkOrder(ctx: Ctx, id: string, input: Partial<z.infer<typeof workOrderSchema>>) {
  assertCan(ctx, "workorders.write");
  return prisma.$transaction(async (tx) => {
    const before = await tx.workOrder.findFirst({ where: { id, deletedAt: null }, include: { invoiceAllocations: { where: { isVoided: false } } } });
    if (!before) throw notFound("Work order");
    const rateChanging = input.agreedRate !== undefined || input.currency !== undefined;
    if (rateChanging && before.invoiceAllocations.length > 0) {
      throw new AppError("FINALIZED", "The agreed rate cannot be changed after the work order has been invoiced. Use a rate correction.");
    }
    if (rateChanging && !can(ctx, "rates.view")) throw new AppError("FORBIDDEN", "You cannot change rates");
    const data: Prisma.WorkOrderUncheckedUpdateInput = {};
    const simple = ["projectId", "siteId", "serviceTypeId", "scope", "parish", "bands", "sectors", "equipmentNotes", "fieldNotes", "rateCardVersionId", "contractorRateCurrency"] as const;
    for (const k of simple) if (input[k] !== undefined) (data as Record<string, unknown>)[k] = input[k];
    if (input.scheduledDate !== undefined) data.scheduledDate = input.scheduledDate ? dateOnly(input.scheduledDate) : null;
    if (input.scheduledEndDate !== undefined) data.scheduledEndDate = input.scheduledEndDate ? dateOnly(input.scheduledEndDate) : null;
    if (input.contractorRate !== undefined) data.contractorRate = input.contractorRate ? D(input.contractorRate) : null;
    if (input.estimatedCost !== undefined) data.estimatedCost = input.estimatedCost ? D(input.estimatedCost) : null;
    if (input.poRequired !== undefined) data.poRequired = input.poRequired;
    if (rateChanging) {
      Object.assign(data, { currency: input.currency ?? before.currency, ...(await woFinancials(tx, { agreedRate: input.agreedRate ?? before.agreedRate?.toString() ?? null, currency: (input.currency ?? before.currency) as CurrencyCode }, before.createdAt)) });
    }
    await tx.workOrder.update({ where: { id }, data });
    const wo = await recomputeWorkOrder(tx, id);
    await audit(tx, ctx, "workorder.update", "work_order", id, { before, after: wo });
    return wo;
  });
}

/** Recompute derived PO and financial status tracks; writes history when they change. */
export async function recomputeWorkOrder(tx: Tx, id: string, changedById?: string | null) {
  const wo = await tx.workOrder.findUniqueOrThrow({
    where: { id },
    include: {
      poAllocations: true,
      invoiceAllocations: { where: { isVoided: false, isPrimaryBilling: true }, include: { invoice: true } },
    },
  });
  const allocated = wo.poAllocations.length ? sum(wo.poAllocations.map((a) => a.amount)) : null;
  const poStatus = derivePoStatus(wo.poRequired, allocated, wo.agreedRate ?? null);
  const financialStatus = deriveFinancialStatus(
    { ...wo, poStatus },
    wo.invoiceAllocations.map((a) => ({ status: a.invoice.status, amountPaid: a.invoice.amountPaid, total: a.invoice.total })),
  );
  const history: Prisma.WorkOrderStatusHistoryCreateManyInput[] = [];
  if (poStatus !== wo.poStatus) history.push({ workOrderId: id, track: "PURCHASE_ORDER", fromStatus: wo.poStatus, toStatus: poStatus, changedById: changedById ?? null });
  if (financialStatus !== wo.financialStatus) history.push({ workOrderId: id, track: "FINANCIAL", fromStatus: wo.financialStatus, toStatus: financialStatus, changedById: changedById ?? null });
  if (history.length === 0) return wo;
  await tx.workOrderStatusHistory.createMany({ data: history });
  const updated = await tx.workOrder.update({ where: { id }, data: { poStatus, financialStatus } });
  // Automation 7: billing requirements satisfied → notify finance (proposed invoice).
  if (financialStatus === "READY_FOR_INVOICING" && wo.financialStatus !== "READY_FOR_INVOICING" && (await getSetting<boolean>("automation.notify_ready_for_invoicing", tx))) {
    await notifyRoles(["FINANCE_OFFICER"], {
      type: "WO_READY_FOR_INVOICING", title: `${wo.number} is ready for invoicing`,
      body: "Billing requirements satisfied: field work complete, accepted, PO allocated.", link: `/invoices/new?workOrderId=${id}`,
      severity: "MEDIUM", dedupeKey: `ready-invoice:${id}`,
    }, tx);
  }
  return updated;
}

export async function transitionWorkOrder(ctx: Ctx, id: string, input: z.infer<typeof transitionSchema>) {
  assertCan(ctx, "workorders.status", "workorders.write");
  return prisma.$transaction(async (tx) => {
    const wo = await tx.workOrder.findFirst({ where: { AND: [workOrderScope(ctx), { id, deletedAt: null }] }, include: { team: { include: { members: true } } } });
    if (!wo) throw notFound("Work order");

    if (input.track === "OPERATIONAL") {
      const to = input.toStatus as WorkOrderOpStatus;
      const from = wo.operationalStatus;
      if (from === to) throw new AppError("INVALID_TRANSITION", `Work order is already ${to}`);
      const allowed = canTransitionOp(from, to);
      let isOverride = false;
      if (!allowed || input.override) {
        if (!can(ctx, "workorders.override")) throw new AppError("INVALID_TRANSITION", `Cannot move from ${from} to ${to}`);
        if (!input.reason || input.reason.length < 10) throw new AppError("VALIDATION", "A management override requires a reason of at least 10 characters");
        isOverride = true;
      } else if (!can(ctx, "workorders.write") && !isFieldTransition(from, to)) {
        throw new AppError("FORBIDDEN", "This transition requires a supervisor");
      }
      if (!isOverride) {
        const g = closeGuard(to, wo.acceptanceStatus);
        if (g) throw new AppError("INVALID_TRANSITION", g);
        if (to === "ASSIGNED" && !wo.teamId) throw new AppError("INVALID_TRANSITION", "Assign a team before marking as assigned");
      }
      const data: Prisma.WorkOrderUpdateInput = { operationalStatus: to };
      if (to === "IN_PROGRESS" && !wo.actualStart) data.actualStart = new Date();
      if (to === "FIELD_WORK_COMPLETED") data.actualCompletion = new Date();
      if (input.evidence) data.fieldNotes = [wo.fieldNotes, input.evidence].filter(Boolean).join("\n");
      await tx.workOrder.update({ where: { id }, data });
      await tx.workOrderStatusHistory.create({ data: { workOrderId: id, track: "OPERATIONAL", fromStatus: from, toStatus: to, reason: input.reason, isOverride, changedById: ctx.userId } });
      await audit(tx, ctx, isOverride ? "workorder.status.override" : "workorder.status", "work_order", id, { before: { operationalStatus: from }, after: { operationalStatus: to }, reason: input.reason ?? undefined });
      // Automation 3 & 5
      if (to === "APPROVED" && (await getSetting<boolean>("automation.notify_wo_approved", tx))) {
        await notifyRoles(["OPERATIONS_MANAGER"], { type: "WO_APPROVED", title: `${wo.number} approved`, body: wo.scope, link: `/work-orders/${id}`, dedupeKey: `wo-approved:${id}` }, tx);
      }
      if (to === "FIELD_WORK_COMPLETED" && wo.team) {
        const users = await tx.user.findMany({ where: { employeeId: { in: [wo.team.leaderId, ...wo.team.members.map((m) => m.employeeId)].filter(Boolean) as string[] } }, select: { id: true } });
        await notifyUsers(users.map((u) => u.id), { type: "REPORT_REQUIRED", title: `Submit completion report for ${wo.number}`, link: `/work-orders/${id}`, severity: "MEDIUM", dedupeKey: `report-req:${id}` }, tx);
      }
    } else {
      // ACCEPTANCE track
      assertCan(ctx, "workorders.write");
      const to = input.toStatus as AcceptanceStatus;
      const from = wo.acceptanceStatus;
      let isOverride = false;
      if (!ACCEPTANCE_TRANSITIONS[from].includes(to) || input.override) {
        if (!can(ctx, "workorders.override")) throw new AppError("INVALID_TRANSITION", `Cannot move acceptance from ${from} to ${to}`);
        if (!input.reason || input.reason.length < 10) throw new AppError("VALIDATION", "A management override requires a reason of at least 10 characters");
        isOverride = true;
      }
      const g = acceptanceGuard(wo.operationalStatus, to);
      if (g && !isOverride) throw new AppError("INVALID_TRANSITION", g);
      if (to === "ACCEPTED" && !input.evidence && !wo.acceptanceEvidence && !isOverride) {
        throw new AppError("VALIDATION", "Record the customer acceptance evidence (e.g. acceptance email reference or signed certificate number)");
      }
      await tx.workOrder.update({
        where: { id },
        data: { acceptanceStatus: to, ...(input.evidence ? { acceptanceEvidence: input.evidence } : {}), ...(to === "ACCEPTED" ? { acceptedAt: new Date() } : {}) },
      });
      await tx.workOrderStatusHistory.create({ data: { workOrderId: id, track: "ACCEPTANCE", fromStatus: from, toStatus: to, reason: input.reason ?? input.evidence, isOverride, changedById: ctx.userId } });
      await audit(tx, ctx, isOverride ? "workorder.acceptance.override" : "workorder.acceptance", "work_order", id, { before: { acceptanceStatus: from }, after: { acceptanceStatus: to, evidence: input.evidence }, reason: input.reason ?? undefined });
    }
    return recomputeWorkOrder(tx, id, ctx.userId);
  }, { isolationLevel: "Serializable" });
}

/** Statuses after which a team/vehicle is free again. */
const RELEASED: WorkOrderOpStatus[] = ["FIELD_WORK_COMPLETED", "REPORT_SUBMITTED", "QA_REVIEW", "CLOSED", "CANCELLED"];

export async function findAssignmentConflicts(tx: Tx, args: { teamId: string; vehicleId?: string | null; start: Date; end: Date; excludeWorkOrderId?: string }) {
  const teamAssignments = await tx.teamAssignment.findMany({
    where: {
      teamId: args.teamId, isActive: true, startDate: { lte: args.end }, endDate: { gte: args.start },
      ...(args.excludeWorkOrderId ? { NOT: { workOrderId: args.excludeWorkOrderId } } : {}),
      OR: [{ workOrderId: null }, { workOrder: { operationalStatus: { notIn: RELEASED } } }],
    },
    include: { workOrder: { select: { number: true } } },
  });
  const conflicts = teamAssignments.map((a) => `Team already assigned to ${a.workOrder?.number ?? "a project"} (${a.startDate.toISOString().slice(0, 10)} – ${a.endDate.toISOString().slice(0, 10)})`);
  if (args.vehicleId) {
    const vehicleWos = await tx.workOrder.findMany({
      where: {
        vehicleId: args.vehicleId, deletedAt: null, operationalStatus: { notIn: RELEASED },
        ...(args.excludeWorkOrderId ? { NOT: { id: args.excludeWorkOrderId } } : {}), scheduledDate: { not: null },
      },
      select: { number: true, scheduledDate: true, scheduledEndDate: true },
    });
    for (const w of vehicleWos) {
      if (rangesOverlap(args.start, args.end, w.scheduledDate!, w.scheduledEndDate ?? w.scheduledDate!)) conflicts.push(`Vehicle already booked for ${w.number}`);
    }
    const v = await tx.vehicle.findUnique({ where: { id: args.vehicleId } });
    if (v && (v.status === "MAINTENANCE" || v.status === "OUT_OF_SERVICE")) conflicts.push(`Vehicle ${v.registration} is ${v.status.toLowerCase().replace(/_/g, " ")}`);
  }
  return conflicts;
}

export async function assignTeam(ctx: Ctx, id: string, input: z.infer<typeof assignSchema>) {
  assertCan(ctx, "workorders.assign");
  return prisma.$transaction(async (tx) => {
    const wo = await tx.workOrder.findFirst({ where: { id, deletedAt: null } });
    if (!wo) throw notFound("Work order");
    if (["CANCELLED", "CLOSED"].includes(wo.operationalStatus)) throw new AppError("INVALID_TRANSITION", "Cannot assign a closed or cancelled work order");
    const start = dateOnly(input.startDate), end = dateOnly(input.endDate);
    if (end < start) throw new AppError("VALIDATION", "End date is before start date");
    const team = await tx.team.findUnique({ where: { id: input.teamId }, include: { members: true } });
    if (!team || !team.isActive) throw new AppError("VALIDATION", "Team not found or inactive");
    const conflicts = await findAssignmentConflicts(tx, { teamId: input.teamId, vehicleId: input.vehicleId, start, end, excludeWorkOrderId: id });
    if (conflicts.length) {
      if (!input.force) throw new AppError("ASSIGNMENT_CONFLICT", conflicts.join("; "), { conflicts });
      if (!can(ctx, "workorders.override") || !input.reason || input.reason.length < 10) {
        throw new AppError("FORBIDDEN", "Overriding an assignment conflict requires management override permission and a reason (10+ characters)");
      }
    }
    await tx.teamAssignment.updateMany({ where: { workOrderId: id, isActive: true }, data: { isActive: false } });
    await tx.teamAssignment.create({ data: { teamId: input.teamId, workOrderId: id, projectId: wo.projectId, startDate: start, endDate: end, notes: input.reason } });
    const nextOp: WorkOrderOpStatus | null = ["APPROVED", "SCHEDULED"].includes(wo.operationalStatus) ? "ASSIGNED" : null;
    await tx.workOrder.update({
      where: { id },
      data: { teamId: input.teamId, vehicleId: input.vehicleId, scheduledDate: start, scheduledEndDate: end, ...(nextOp ? { operationalStatus: nextOp } : {}) },
    });
    if (nextOp) await tx.workOrderStatusHistory.create({ data: { workOrderId: id, track: "OPERATIONAL", fromStatus: wo.operationalStatus, toStatus: nextOp, reason: `Team ${team.name} assigned`, changedById: ctx.userId, isOverride: conflicts.length > 0 } });
    await audit(tx, ctx, conflicts.length ? "workorder.assign.override" : "workorder.assign", "work_order", id, { after: { teamId: input.teamId, vehicleId: input.vehicleId, start: input.startDate, end: input.endDate, conflicts }, reason: input.reason ?? undefined });
    // Automation 4: notify team members
    if (await getSetting<boolean>("automation.notify_team_assigned", tx)) {
      const users = await tx.user.findMany({ where: { employeeId: { in: [team.leaderId, ...team.members.map((m) => m.employeeId)].filter(Boolean) as string[] } }, select: { id: true } });
      await notifyUsers(users.map((u) => u.id), { type: "TEAM_ASSIGNED", title: `New assignment: ${wo.number}`, body: `${wo.scope} — ${input.startDate}`, link: `/work-orders/${id}`, dedupeKey: `assign:${id}:${input.teamId}:${input.startDate}` }, tx);
    }
    return { conflictsOverridden: conflicts };
  }, { isolationLevel: "Serializable" });
}

/** Allocate (part of) a purchase order to a work order. Prevents over-allocation without an approved exception. */
export async function allocatePurchaseOrder(ctx: Ctx, workOrderId: string, input: z.infer<typeof allocationSchema>) {
  assertCan(ctx, "po.write");
  return prisma.$transaction(async (tx) => {
    const wo = await tx.workOrder.findFirst({ where: { id: workOrderId, deletedAt: null } });
    if (!wo) throw notFound("Work order");
    const po = await tx.purchaseOrder.findFirst({ where: { id: input.purchaseOrderId, deletedAt: null }, include: { allocations: true, items: true } });
    if (!po) throw notFound("Purchase order");
    if (po.customerId !== wo.customerId) throw new AppError("VALIDATION", "Purchase order belongs to a different customer");
    if (po.currency !== wo.currency) throw new AppError("PO_CURRENCY_MISMATCH", `PO is in ${po.currency} but the work order rate is in ${wo.currency}`);
    if (po.status === "CANCELLED") throw new AppError("VALIDATION", "Purchase order is cancelled");
    if (po.expiryDate && po.expiryDate < dateOnly(new Date().toISOString())) throw new AppError("VALIDATION", `Purchase order expired on ${po.expiryDate.toISOString().slice(0, 10)}`);
    const amount = input.amount ? D(input.amount) : wo.agreedRate ? D(wo.agreedRate) : null;
    if (!amount || amount.lte(0)) throw new AppError("VALIDATION", "Enter the amount to allocate (the work order has no agreed rate)");
    const already = sum(po.allocations.filter((a) => a.workOrderId !== workOrderId).map((a) => a.amount));
    const remaining = D(po.totalValue).minus(already);
    const warnings: string[] = [];
    let approvalRequestId: string | null = null;
    if (amount.gt(remaining)) {
      if (!input.exceptionApprovalId) {
        throw new AppError("PO_OVER_ALLOCATION", `PO ${po.poNumber} has ${remaining.toFixed(2)} ${po.currency} unallocated; ${amount.toFixed(2)} requested. Request a management exception to proceed.`, { remaining: remaining.toFixed(2) });
      }
      await consumeApproval(tx, input.exceptionApprovalId, "PO_OVER_ALLOCATION_EXCEPTION", "work_order", workOrderId);
      approvalRequestId = input.exceptionApprovalId;
      warnings.push("Over-allocation approved by management exception");
    }
    let item = null;
    if (input.poItemId) {
      item = po.items.find((i) => i.id === input.poItemId);
      if (!item) throw new AppError("VALIDATION", "PO line not found on this purchase order");
      if (wo.agreedRate && !D(item.unitPrice).equals(D(wo.agreedRate))) {
        warnings.push(`PO line unit price ${D(item.unitPrice).toFixed(2)} differs from agreed rate ${D(wo.agreedRate).toFixed(2)}`);
      }
    }
    await tx.workOrderPoAllocation.upsert({
      where: { workOrderId_purchaseOrderId: { workOrderId, purchaseOrderId: po.id } },
      create: { workOrderId, purchaseOrderId: po.id, poItemId: input.poItemId, amount: round2(amount), approvalRequestId, createdById: ctx.userId },
      update: { amount: round2(amount), poItemId: input.poItemId, approvalRequestId },
    });
    await audit(tx, ctx, "workorder.po.allocate", "work_order", workOrderId, { after: { poNumber: po.poNumber, amount: amount.toFixed(2), warnings } });
    await recomputeWorkOrder(tx, workOrderId, ctx.userId);
    return { warnings };
  }, { isolationLevel: "Serializable" });
}

export async function removePoAllocation(ctx: Ctx, workOrderId: string, purchaseOrderId: string) {
  assertCan(ctx, "po.write");
  return prisma.$transaction(async (tx) => {
    const wo = await tx.workOrder.findUniqueOrThrow({ where: { id: workOrderId }, include: { invoiceAllocations: { where: { isVoided: false } } } });
    if (wo.invoiceAllocations.length) throw new AppError("FINALIZED", "Cannot remove a PO allocation from an invoiced work order");
    await tx.workOrderPoAllocation.delete({ where: { workOrderId_purchaseOrderId: { workOrderId, purchaseOrderId } } });
    await audit(tx, ctx, "workorder.po.deallocate", "work_order", workOrderId, { before: { purchaseOrderId } });
    return recomputeWorkOrder(tx, workOrderId, ctx.userId);
  });
}

export async function softDeleteWorkOrder(ctx: Ctx, id: string) {
  assertCan(ctx, "workorders.write");
  const wo = await prisma.workOrder.findFirst({ where: { id, deletedAt: null }, include: { invoiceAllocations: { where: { isVoided: false } } } });
  if (!wo) throw notFound("Work order");
  if (wo.invoiceAllocations.length) throw new AppError("FINALIZED", "Invoiced work orders cannot be deleted");
  await prisma.workOrder.update({ where: { id }, data: { deletedAt: new Date() } });
  await audit(null, ctx, "workorder.delete", "work_order", id, { before: wo });
}
