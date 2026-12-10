import { prisma } from "../db";
import type { Ctx } from "../auth/context";
import { assertCan, can } from "../auth/context";
import { audit } from "../audit";
import { notFound } from "../errors";
import type { z } from "zod";
import type { customerSchema, contactSchema, contractSchema } from "../validation";
import { nextNumber } from "./numbering";
import { D, sum } from "@/lib/money";
import { dateOnly } from "@/lib/dates";

export async function listCustomers(ctx: Ctx, q?: string) {
  assertCan(ctx, "customers.read");
  const customers = await prisma.customer.findMany({
    where: { deletedAt: null, ...(q ? { name: { contains: q, mode: "insensitive" } } : {}) },
    orderBy: { name: "asc" },
    include: { _count: { select: { projects: { where: { deletedAt: null, status: { in: ["ACTIVE", "PLANNED"] } } }, workOrders: true } } },
  });
  const balances = can(ctx, "finance.view") ? await customerBalances() : new Map();
  return customers.map((c) => ({ ...c, outstandingBase: balances.get(c.id) ?? null }));
}

/** Outstanding receivable per customer in JMD base (open invoice balance × invoice rate). */
export async function customerBalances(): Promise<Map<string, string>> {
  const open = await prisma.invoice.findMany({
    where: { status: { in: ["ISSUED", "PARTIALLY_PAID"] } },
    select: { customerId: true, balance: true, exchangeRate: true },
  });
  const m = new Map<string, ReturnType<typeof D>>();
  for (const i of open) m.set(i.customerId, (m.get(i.customerId) ?? D(0)).plus(D(i.balance).times(i.exchangeRate)));
  return new Map([...m].map(([k, v]) => [k, v.toFixed(2)]));
}

export async function getCustomer(ctx: Ctx, id: string) {
  assertCan(ctx, "customers.read");
  const c = await prisma.customer.findFirst({
    where: { id, deletedAt: null },
    include: {
      contacts: { orderBy: [{ isPrimary: "desc" }, { name: "asc" }] },
      contracts: { orderBy: { startDate: "desc" } },
      projects: { where: { deletedAt: null }, orderBy: { createdAt: "desc" } },
      rateCards: { include: { serviceType: true, versions: { orderBy: { version: "desc" }, take: 1 } } },
    },
  });
  if (!c) throw notFound("Customer");
  const finance = can(ctx, "finance.view");
  const [invoices, payments] = finance
    ? await Promise.all([
        prisma.invoice.findMany({ where: { customerId: id }, orderBy: { invoiceDate: "desc" }, take: 50 }),
        prisma.payment.findMany({ where: { customerId: id }, orderBy: { paymentDate: "desc" }, take: 50 }),
      ])
    : [[], []];
  const outstanding = sum(invoices.filter((i) => ["ISSUED", "PARTIALLY_PAID"].includes(i.status)).map((i) => D(i.balance).times(i.exchangeRate)));
  return { ...c, invoices, payments, outstandingBase: finance ? outstanding.toFixed(2) : null, internalNotes: c.internalNotes };
}

export async function createCustomer(ctx: Ctx, input: z.infer<typeof customerSchema>) {
  assertCan(ctx, "customers.write");
  return prisma.$transaction(async (tx) => {
    const code = await nextNumber(tx, "CUS", { pad: 4 });
    const c = await tx.customer.create({ data: { ...input, code } });
    await audit(tx, ctx, "customer.create", "customer", c.id, { after: c });
    return c;
  });
}

export async function updateCustomer(ctx: Ctx, id: string, input: Partial<z.infer<typeof customerSchema>>) {
  assertCan(ctx, "customers.write");
  return prisma.$transaction(async (tx) => {
    const before = await tx.customer.findFirst({ where: { id, deletedAt: null } });
    if (!before) throw notFound("Customer");
    const c = await tx.customer.update({ where: { id }, data: input });
    await audit(tx, ctx, "customer.update", "customer", id, { before, after: c });
    return c;
  });
}

export async function deleteCustomer(ctx: Ctx, id: string) {
  assertCan(ctx, "customers.write");
  const c = await prisma.customer.update({ where: { id }, data: { deletedAt: new Date(), status: "INACTIVE" } });
  await audit(null, ctx, "customer.delete", "customer", id, { before: c });
}

export async function addContact(ctx: Ctx, customerId: string, input: z.infer<typeof contactSchema>) {
  assertCan(ctx, "customers.write");
  const c = await prisma.customerContact.create({ data: { ...input, customerId } });
  await audit(null, ctx, "customer.contact.create", "customer", customerId, { after: c });
  return c;
}

export async function deleteContact(ctx: Ctx, customerId: string, contactId: string) {
  assertCan(ctx, "customers.write");
  await prisma.customerContact.deleteMany({ where: { id: contactId, customerId } });
  await audit(null, ctx, "customer.contact.delete", "customer", customerId, { before: { contactId } });
}

export async function addContract(ctx: Ctx, customerId: string, input: z.infer<typeof contractSchema>) {
  assertCan(ctx, "customers.write");
  const c = await prisma.contract.create({
    data: {
      ...input, customerId, startDate: dateOnly(input.startDate), endDate: input.endDate ? dateOnly(input.endDate) : null,
      value: input.value ? D(input.value) : null,
    },
  });
  await audit(null, ctx, "customer.contract.create", "contract", c.id, { after: c });
  return c;
}

/** Contracts expiring within their renewal notice window (renewal reminders). */
export async function expiringContracts(withinDays = 90) {
  const today = new Date();
  const limit = new Date(today.getTime() + withinDays * 86400_000);
  return prisma.contract.findMany({
    where: { endDate: { gte: dateOnly(today.toISOString()), lte: limit } },
    include: { customer: true }, orderBy: { endDate: "asc" },
  });
}
