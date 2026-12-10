import { prisma } from "@/server/db";
import { seedBase } from "@/server/seed/base";
import { ROLES } from "@/server/auth/permissions";
import type { Ctx } from "@/server/auth/context";
import { assertTestDatabase } from "./db-guard";
import { createCustomer } from "@/server/services/customers";
import { createProject } from "@/server/services/projects";
import { createWorkOrder, transitionWorkOrder, assignTeam, allocatePurchaseOrder } from "@/server/services/workorders";
import { createPurchaseOrder } from "@/server/services/purchase-orders";
import { customerSchema, projectSchema, workOrderSchema, poSchema, transitionSchema } from "@/server/validation";

export { prisma };

/** Empties every application table (test database only). */
export async function resetDb() {
  assertTestDatabase(process.env.DATABASE_URL ?? "");
  const tables = await prisma.$queryRaw<Array<{ tablename: string }>>`SELECT tablename FROM pg_tables WHERE schemaname = 'public' AND tablename <> '_prisma_migrations'`;
  await prisma.$executeRawUnsafe(`TRUNCATE ${tables.map((t) => `"${t.tablename}"`).join(", ")} RESTART IDENTITY CASCADE`);
  await seedBase(prisma);
  // Deterministic FX for the tests: 1 USD = 150 JMD, 1 EUR = 165 JMD.
  await prisma.exchangeRate.createMany({ data: [
    { fromCurrency: "USD", toCurrency: "JMD", rate: "150", effectiveDate: new Date("2020-01-01"), source: "TEST" },
    { fromCurrency: "EUR", toCurrency: "JMD", rate: "165", effectiveDate: new Date("2020-01-01"), source: "TEST" },
  ] });
}

let n = 0;
/** Creates a real user holding exactly one role and returns a context with that role's permissions (no system bypass). */
export async function userCtx(role: keyof typeof ROLES | string, extra: { employeeId?: string; customerId?: string } = {}): Promise<Ctx> {
  const r = await prisma.role.findUniqueOrThrow({ where: { key: role } });
  const u = await prisma.user.create({ data: { email: `${role.toLowerCase()}-${++n}@test.local`, name: `${role} ${n}`, passwordHash: "x", ...extra, roles: { create: [{ roleId: r.id }] } } });
  return { userId: u.id, name: u.name, email: u.email, roles: [role], permissions: new Set(ROLES[role].permissions), customerId: extra.customerId ?? null, employeeId: extra.employeeId ?? null };
}

export async function serviceId(code: string) {
  return (await prisma.serviceType.findUniqueOrThrow({ where: { code } })).id;
}

export interface World {
  md: Ctx; ops: Ctx; finance: Ctx; lead: Ctx; tech: Ctx; otherTech: Ctx; pm: Ctx;
  customerId: string; projectId: string; teamId: string; otherTeamId: string; leadEmployeeId: string;
}

/** A small company: one customer, one project, two teams, and users for the main roles. */
export async function buildWorld(): Promise<World> {
  const md = await userCtx("MANAGING_DIRECTOR");
  const ops = await userCtx("OPERATIONS_MANAGER");
  const finance = await userCtx("FINANCE_OFFICER");
  const pm = await userCtx("PROJECT_MANAGER");
  const e1 = await prisma.employee.create({ data: { employeeNumber: "T-001", firstName: "Lead", lastName: "One" } });
  const e2 = await prisma.employee.create({ data: { employeeNumber: "T-002", firstName: "Tech", lastName: "Two" } });
  const e3 = await prisma.employee.create({ data: { employeeNumber: "T-003", firstName: "Tech", lastName: "Three" } });
  const team = await prisma.team.create({ data: { name: "Team A", leaderId: e1.id, members: { create: [{ employeeId: e1.id }, { employeeId: e2.id }] } } });
  const other = await prisma.team.create({ data: { name: "Team B", members: { create: [{ employeeId: e3.id }] } } });
  const lead = await userCtx("TEAM_LEADER", { employeeId: e1.id });
  const tech = await userCtx("FIELD_TECHNICIAN", { employeeId: e2.id });
  const otherTech = await userCtx("FIELD_TECHNICIAN", { employeeId: e3.id });
  const c = await createCustomer(md, customerSchema.parse({ name: "Test Telecom Ltd", preferredCurrency: "JMD", paymentTermsDays: 30 }));
  const p = await createProject(md, projectSchema.parse({ name: "Test Project", customerId: c.id, status: "ACTIVE", currency: "JMD", estimatedBudget: "1000000" }));
  return { md, ops, finance, lead, tech, otherTech, pm, customerId: c.id, projectId: p.id, teamId: team.id, otherTeamId: other.id, leadEmployeeId: e1.id };
}

export async function newWorkOrder(w: World, o: { rate?: string; currency?: "JMD" | "USD"; service?: string; scope?: string } = {}) {
  return createWorkOrder(w.ops, workOrderSchema.parse({
    customerId: w.customerId, projectId: w.projectId, serviceTypeId: await serviceId(o.service ?? "SST"), scope: o.scope ?? "SST – 4 bands",
    agreedRate: o.rate ?? "38000", currency: o.currency ?? "JMD", bands: 4, sectors: 3,
  }));
}

export async function newPo(w: World, poNumber: string, lines: Array<[number, string]>, currency: "JMD" | "USD" = "JMD") {
  return createPurchaseOrder(w.finance, poSchema.parse({
    poNumber, customerId: w.customerId, projectId: w.projectId, dateReceived: "2026-01-05", currency,
    items: lines.map(([q, price], i) => ({ description: `Line ${i + 1}`, quantity: String(q), unitPrice: price })),
  }));
}

const t = (ctx: Ctx, id: string, track: "OPERATIONAL" | "ACCEPTANCE", toStatus: string, extra: { evidence?: string; reason?: string; override?: boolean } = {}) =>
  transitionWorkOrder(ctx, id, transitionSchema.parse({ track, toStatus, ...extra }));
export { t as transition };

/** Drives a work order from REQUESTED to ACCEPTED (ready for invoicing when a PO is allocated). */
export async function completeAndAccept(w: World, woId: string, opts: { po?: { id: string; items: Array<{ id: string }> }; start?: string } = {}) {
  await t(w.ops, woId, "OPERATIONAL", "AWAITING_APPROVAL");
  await t(w.md, woId, "OPERATIONAL", "APPROVED");
  if (opts.po) await allocatePurchaseOrder(w.finance, woId, { purchaseOrderId: opts.po.id, poItemId: opts.po.items[0].id, exceptionApprovalId: null });
  const start = opts.start ?? `2026-0${1 + (++n % 8)}-${String(1 + (n % 20)).padStart(2, "0")}`;
  await assignTeam(w.ops, woId, { teamId: w.teamId, vehicleId: null, startDate: start, endDate: start, force: false, reason: null });
  await t(w.lead, woId, "OPERATIONAL", "IN_PROGRESS");
  await t(w.lead, woId, "OPERATIONAL", "FIELD_WORK_COMPLETED", { evidence: "Logs uploaded" });
  await t(w.lead, woId, "OPERATIONAL", "REPORT_SUBMITTED");
  await t(w.ops, woId, "OPERATIONAL", "QA_REVIEW");
  await t(w.ops, woId, "ACCEPTANCE", "PENDING");
  await t(w.ops, woId, "ACCEPTANCE", "ACCEPTED", { evidence: "Customer acceptance email" });
  return prisma.workOrder.findUniqueOrThrow({ where: { id: woId } });
}
