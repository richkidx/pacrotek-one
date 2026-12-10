import { prisma } from "../db";
import type { Ctx } from "../auth/context";
import { assertCan, can } from "../auth/context";
import { audit } from "../audit";
import { AppError, notFound } from "../errors";
import type { z } from "zod";
import type { projectSchema, taskSchema } from "../validation";
import { nextNumber } from "./numbering";
import { D } from "@/lib/money";
import { dateOnly } from "@/lib/dates";
import { projectProfitability } from "./profitability";

function toData(input: Partial<z.infer<typeof projectSchema>>) {
  const d: Record<string, unknown> = { ...input };
  for (const k of ["startDate", "expectedEndDate"] as const) if (k in input) d[k] = input[k] ? dateOnly(input[k]!) : null;
  for (const k of ["contractValue", "estimatedBudget"] as const) if (k in input) d[k] = input[k] ? D(input[k]!) : null;
  return d;
}

export async function listProjects(ctx: Ctx, filter: { customerId?: string; status?: string; q?: string } = {}) {
  assertCan(ctx, "projects.read");
  return prisma.project.findMany({
    where: {
      deletedAt: null,
      ...(filter.customerId ? { customerId: filter.customerId } : {}),
      ...(filter.status ? { status: filter.status as never } : {}),
      ...(filter.q ? { OR: [{ name: { contains: filter.q, mode: "insensitive" } }, { number: { contains: filter.q, mode: "insensitive" } }] } : {}),
    },
    include: { customer: { select: { id: true, name: true } }, projectManager: { select: { name: true } }, serviceType: true, _count: { select: { workOrders: true, sites: true } } },
    orderBy: [{ status: "asc" }, { createdAt: "desc" }],
  });
}

export async function getProject(ctx: Ctx, id: string) {
  assertCan(ctx, "projects.read");
  const p = await prisma.project.findFirst({
    where: { id, deletedAt: null },
    include: {
      customer: true, contract: true, projectManager: { select: { id: true, name: true } }, serviceType: true,
      tasks: { orderBy: [{ sortOrder: "asc" }, { dueDate: "asc" }] },
      sites: { include: { site: true } },
      workOrders: { where: { deletedAt: null }, include: { site: true, team: true, serviceType: true }, orderBy: { createdAt: "desc" } },
      purchaseOrders: { where: { deletedAt: null } },
      teamAssignments: { include: { team: true } },
    },
  });
  if (!p) throw notFound("Project");
  const finance = can(ctx, "finance.view");
  const profitability = finance ? (await projectProfitability([id]))[0] ?? null : null;
  const invoices = finance ? await prisma.invoice.findMany({ where: { projectId: id }, orderBy: { invoiceDate: "desc" } }) : [];
  const expenses = can(ctx, "expenses.read_all") ? await prisma.expense.findMany({ where: { projectId: id, deletedAt: null }, orderBy: { expenseDate: "desc" }, include: { submittedBy: { select: { name: true } } } }) : [];
  const activity = await prisma.auditLog.findMany({ where: { entityType: "project", entityId: id }, orderBy: { createdAt: "desc" }, take: 30, include: { user: { select: { name: true } } } });
  if (!finance) {
    return { ...p, contractValue: null, estimatedBudget: null, invoices, expenses, profitability, activity, purchaseOrders: [] };
  }
  return { ...p, invoices, expenses, profitability, activity };
}

export async function createProject(ctx: Ctx, input: z.infer<typeof projectSchema>) {
  assertCan(ctx, "projects.write");
  return prisma.$transaction(async (tx) => {
    const customer = await tx.customer.findFirst({ where: { id: input.customerId, deletedAt: null } });
    if (!customer) throw new AppError("VALIDATION", "Customer not found");
    const number = await nextNumber(tx, "PRJ", { year: new Date().getUTCFullYear(), pad: 3 });
    const p = await tx.project.create({ data: { ...(toData(input) as object), number } as never });
    await audit(tx, ctx, "project.create", "project", p.id, { after: p });
    return p;
  });
}

export async function updateProject(ctx: Ctx, id: string, input: Partial<z.infer<typeof projectSchema>>) {
  assertCan(ctx, "projects.write");
  return prisma.$transaction(async (tx) => {
    const before = await tx.project.findFirst({ where: { id, deletedAt: null } });
    if (!before) throw notFound("Project");
    const data = toData(input);
    if (input.status === "COMPLETED" && !before.actualEndDate) data.actualEndDate = dateOnly(new Date().toISOString());
    const p = await tx.project.update({ where: { id }, data: data as never });
    await audit(tx, ctx, "project.update", "project", id, { before, after: p });
    return p;
  });
}

export async function addTask(ctx: Ctx, projectId: string, input: z.infer<typeof taskSchema>) {
  assertCan(ctx, "projects.write");
  const t = await prisma.projectTask.create({
    data: {
      projectId, title: input.title, isMilestone: input.isMilestone, status: input.status, dependsOnId: input.dependsOnId,
      startDate: input.startDate ? dateOnly(input.startDate) : null, dueDate: input.dueDate ? dateOnly(input.dueDate) : null,
    },
  });
  await audit(null, ctx, "project.task.create", "project", projectId, { after: t });
  return t;
}

export async function updateTaskStatus(ctx: Ctx, projectId: string, taskId: string, status: string) {
  assertCan(ctx, "projects.write");
  const task = await prisma.projectTask.findFirst({ where: { id: taskId, projectId }, include: { dependsOn: true } });
  if (!task) throw notFound("Task");
  if (status === "DONE" && task.dependsOn && task.dependsOn.status !== "DONE") {
    throw new AppError("INVALID_TRANSITION", `Task depends on "${task.dependsOn.title}" which is not complete`);
  }
  const t = await prisma.projectTask.update({ where: { id: taskId }, data: { status, completedAt: status === "DONE" ? new Date() : null } });
  await audit(null, ctx, "project.task.status", "project", projectId, { before: { status: task.status }, after: { taskId, status } });
  return t;
}

export async function linkSites(ctx: Ctx, projectId: string, siteIds: string[]) {
  assertCan(ctx, "projects.write");
  await prisma.projectSite.createMany({ data: siteIds.map((siteId) => ({ projectId, siteId })), skipDuplicates: true });
  await audit(null, ctx, "project.sites.link", "project", projectId, { after: { siteIds } });
}
