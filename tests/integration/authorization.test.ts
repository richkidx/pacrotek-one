import { describe, it, expect, beforeAll } from "vitest";
import { prisma, resetDb, buildWorld, newWorkOrder, userCtx, transition, type World } from "../helpers";
import { listWorkOrders, getWorkOrder, assignTeam } from "@/server/services/workorders";
import { listInvoices, createInvoice } from "@/server/services/invoices";
import { listEmployees } from "@/server/services/people";
import { submitExpense, decideExpense, listExpenses } from "@/server/services/expenses";
import { createRateCard, verifyRateVersion, resolveRate } from "@/server/services/ratecards";
import { listPayments } from "@/server/services/payments";
import { profitability } from "@/server/services/profitability";
import { expenseSchema, invoiceSchema, rateCardSchema, customerSchema } from "@/server/validation";
import { createCustomer } from "@/server/services/customers";
import { serviceId } from "../helpers";

let w: World;
let teamAWo: string, teamBWo: string;
beforeAll(async () => {
  await resetDb(); w = await buildWorld();
  const a = await newWorkOrder(w, { scope: "Team A job" });
  const b = await newWorkOrder(w, { scope: "Team B job" });
  for (const id of [a.id, b.id]) { await transition(w.ops, id, "OPERATIONAL", "AWAITING_APPROVAL"); await transition(w.md, id, "OPERATIONAL", "APPROVED"); }
  await assignTeam(w.ops, a.id, { teamId: w.teamId, vehicleId: null, startDate: "2026-03-01", endDate: "2026-03-02", force: false, reason: null });
  await assignTeam(w.ops, b.id, { teamId: w.otherTeamId, vehicleId: null, startDate: "2026-03-01", endDate: "2026-03-02", force: false, reason: null });
  teamAWo = a.id; teamBWo = b.id;
});

describe("row-level scoping and redaction (server-side)", () => {
  it("field technicians see only their own team's work orders", async () => {
    const mine = await listWorkOrders(w.tech);
    expect(mine.map((x) => x.id)).toEqual([teamAWo]);
    await expect(getWorkOrder(w.tech, teamBWo)).rejects.toMatchObject({ code: "NOT_FOUND" });
    expect((await listWorkOrders(w.ops)).length).toBe(2);
  });
  it("strips rates and costs for roles without rates.view", async () => {
    const wo = await getWorkOrder(w.tech, teamAWo);
    expect(wo.agreedRate).toBeNull();
    expect(wo.agreedRateBase).toBeNull();
    expect((wo as { ratesRedacted?: boolean }).ratesRedacted).toBe(true);
    expect((await getWorkOrder(w.finance, teamAWo)).agreedRate?.toFixed(2)).toBe("38000.00");
  });
  it("hides employee compensation unless the role is HR/management", async () => {
    await prisma.employee.updateMany({ data: { salary: "250000", payRate: "15000" } });
    const asOps = await listEmployees(w.ops);
    expect(asOps.every((e) => e.salary === null && e.payRate === null)).toBe(true);
    const hr = await userCtx("HR_OFFICER");
    expect((await listEmployees(hr)).some((e) => e.salary !== null)).toBe(true);
  });
  it("customer portal users only see their own company's issued invoices", async () => {
    const other = await createCustomer(w.md, customerSchema.parse({ name: "Other Co" }));
    const portal = await userCtx("CUSTOMER_PORTAL", { customerId: other.id });
    expect(await listInvoices(portal)).toEqual([]);
    await expect(listWorkOrders(portal)).resolves.toEqual([]);
  });
});

describe("action permissions", () => {
  it("field users may only perform field transitions on their own work orders", async () => {
    await expect(transition(w.tech, teamAWo, "OPERATIONAL", "CANCELLED")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(transition(w.otherTech, teamAWo, "OPERATIONAL", "IN_PROGRESS")).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(transition(w.tech, teamAWo, "OPERATIONAL", "IN_PROGRESS")).resolves.toMatchObject({ operationalStatus: "IN_PROGRESS" });
  });
  it("invalid transitions need workorders.override plus a reason, and are audited", async () => {
    await expect(transition(w.finance, teamBWo, "OPERATIONAL", "CLOSED", { override: true, reason: "Customer confirmed by phone" })).rejects.toMatchObject({ code: expect.stringMatching(/FORBIDDEN|INVALID_TRANSITION/) });
    await expect(transition(w.md, teamBWo, "OPERATIONAL", "FIELD_WORK_COMPLETED", { override: true, reason: "short" })).rejects.toMatchObject({ code: "VALIDATION" });
    await transition(w.md, teamBWo, "OPERATIONAL", "FIELD_WORK_COMPLETED", { override: true, reason: "Work verified on site by the MD" });
    const h = await prisma.workOrderStatusHistory.findFirstOrThrow({ where: { workOrderId: teamBWo, toStatus: "FIELD_WORK_COMPLETED" } });
    expect(h.isOverride).toBe(true);
    expect(await prisma.auditLog.count({ where: { entityId: teamBWo, action: "workorder.status.override" } })).toBe(1);
  });
  it("only finance roles can create invoices or see payments", async () => {
    const input = invoiceSchema.parse({ customerId: w.customerId, invoiceDate: "2026-11-01", currency: "JMD", lines: [{ description: "Manual line", quantity: "1", unitPrice: "100" }] });
    await expect(createInvoice(w.ops, input)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(createInvoice(w.tech, input)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(listPayments(w.pm)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(listInvoices(w.tech)).rejects.toMatchObject({ code: "FORBIDDEN" });
  });
});

describe("expense approval workflow", () => {
  const exp = (amount: string) => expenseSchema.parse({ expenseDate: "2026-11-10", category: "FUEL", description: "Fuel for site visit", amount, currency: "JMD", projectId: w.projectId });
  it("forbids self-approval and requires senior approval above the threshold", async () => {
    const own = await submitExpense(w.ops, exp("4000"));
    await expect(decideExpense(w.ops, own.id, "APPROVED")).rejects.toMatchObject({ code: "SELF_APPROVAL" });

    const big = await submitExpense(w.tech, exp("75000"));
    expect(big.requiresManagementApproval).toBe(true);
    await expect(decideExpense(w.ops, big.id, "APPROVED")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(decideExpense(w.tech, big.id, "APPROVED")).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(decideExpense(w.md, big.id, "REJECTED")).rejects.toMatchObject({ code: "VALIDATION" }); // needs a reason
    await expect(decideExpense(w.md, big.id, "APPROVED")).resolves.toMatchObject({ status: "APPROVED" });
  });
  it("flags a likely duplicate", async () => {
    await submitExpense(w.tech, exp("6100"));
    const dup = await submitExpense(w.tech, exp("6100"));
    expect(dup.isDuplicateSuspect).toBe(true);
  });
  it("field users only list their own expenses", async () => {
    const mine = await listExpenses(w.tech);
    expect(mine.every((e) => e.submittedById === w.tech.userId)).toBe(true);
    expect((await listExpenses(w.ops)).length).toBeGreaterThan(mine.length);
  });
  it("approved project costs reduce profitability; pending ones do not", async () => {
    const row = (await profitability("project")).find((r) => r.key === w.projectId)!;
    expect(row.directCost).toBe("75000.00"); // only the approved expense counts
  });
});

describe("rate cards", () => {
  it("are versioned, verified by a different manager and resolved by specificity", async () => {
    const svc = await serviceId("SST");
    const generic = await createRateCard(w.finance, rateCardSchema.parse({ name: "SST 1–4 bands", rateType: "CUSTOMER_BILLING", serviceTypeId: svc, unit: "PER_SITE", minBands: 1, maxBands: 4, amount: "38000", currency: "JMD", effectiveFrom: "2026-01-01" }));
    const specific = await createRateCard(w.finance, rateCardSchema.parse({ name: "SST 1–4 bands – Test Telecom", rateType: "CUSTOMER_BILLING", serviceTypeId: svc, customerId: w.customerId, unit: "PER_SITE", minBands: 1, maxBands: 4, amount: "40000", currency: "JMD", effectiveFrom: "2026-01-01" }));
    const q = { rateType: "CUSTOMER_BILLING" as const, serviceTypeId: svc, customerId: w.customerId, bands: 3, onDate: new Date("2026-06-01") };
    const r1 = await resolveRate(q);
    expect(r1).toMatchObject({ amount: "40000.00", verified: false });
    expect(r1?.warning).toMatch(/verification/);
    // Finance can enter rates but not verify them; a manager cannot verify a rate they entered themselves.
    await expect(verifyRateVersion(w.finance, specific.versions[0].id, "VERIFIED")).rejects.toMatchObject({ code: "FORBIDDEN" });
    const own = await createRateCard(w.md, rateCardSchema.parse({ name: "SSV – MD entered", rateType: "CUSTOMER_BILLING", serviceTypeId: await serviceId("SSV"), unit: "PER_SITE", amount: "60000", currency: "JMD", effectiveFrom: "2026-01-01" }));
    await expect(verifyRateVersion(w.md, own.versions[0].id, "VERIFIED")).rejects.toMatchObject({ code: "SELF_APPROVAL" });
    await verifyRateVersion(w.md, specific.versions[0].id, "VERIFIED");
    expect(await resolveRate(q)).toMatchObject({ amount: "40000.00", verified: true, warning: null });
    expect(await resolveRate({ ...q, customerId: null })).toMatchObject({ amount: "38000.00", rateCardId: generic.id });
    expect(await resolveRate({ ...q, bands: 6 })).toBeNull(); // outside the 1–4 band range
  });
});
