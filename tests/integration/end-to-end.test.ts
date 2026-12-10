/**
 * Acceptance criterion: customer → project → site → work order → team → agreed rate → PO →
 * expenses → completion → acceptance → invoice → payment → profitability.
 */
import { describe, it, expect, beforeAll } from "vitest";
import { prisma, resetDb, userCtx, serviceId, transition } from "../helpers";
import { createCustomer } from "@/server/services/customers";
import { createProject } from "@/server/services/projects";
import { createSite } from "@/server/services/sites";
import { createWorkOrder, assignTeam, allocatePurchaseOrder, getWorkOrder } from "@/server/services/workorders";
import { createRateCard, verifyRateVersion, resolveRate } from "@/server/services/ratecards";
import { createPurchaseOrder, getPurchaseOrder } from "@/server/services/purchase-orders";
import { submitExpense, decideExpense } from "@/server/services/expenses";
import { createInvoice, issueInvoice } from "@/server/services/invoices";
import { recordPayment, verifyPayment } from "@/server/services/payments";
import { profitability, projectProfitability } from "@/server/services/profitability";
import { executiveDashboard } from "@/server/services/dashboard";
import { customerSchema, projectSchema, siteSchema, workOrderSchema, rateCardSchema, poSchema, expenseSchema, invoiceSchema, paymentSchema } from "@/server/validation";

beforeAll(resetDb);

describe("full operational and financial workflow", () => {
  it("runs from customer to profitability with exact figures", async () => {
    const md = await userCtx("MANAGING_DIRECTOR"), ops = await userCtx("OPERATIONS_MANAGER"), fin = await userCtx("FINANCE_OFFICER");
    const lead = await prisma.employee.create({ data: { employeeNumber: "E-1", firstName: "Lead", lastName: "Tester" } });
    const team = await prisma.team.create({ data: { name: "DT Team", leaderId: lead.id, members: { create: [{ employeeId: lead.id }] } } });
    const leadCtx = await userCtx("TEAM_LEADER", { employeeId: lead.id });
    const svc = await serviceId("CLUSTER_DT");

    // Customer, project, site
    const cust = await createCustomer(md, customerSchema.parse({ name: "Island Mobile Ltd", preferredCurrency: "USD", paymentTermsDays: 30 }));
    const proj = await createProject(md, projectSchema.parse({ name: "Cluster optimisation", customerId: cust.id, status: "ACTIVE", currency: "USD", contractValue: "19000", estimatedBudget: "1000000" }));
    const site = await createSite(md, siteSchema.parse({ siteCode: "JM-KGN-001", name: "Kingston 1", customerId: cust.id, parish: "KINGSTON", latitude: 17.99, longitude: -76.79 }));

    // Agreed rate from a verified rate card (USD 9,500 per cluster)
    const card = await createRateCard(fin, rateCardSchema.parse({ name: "Cluster DT", rateType: "CUSTOMER_BILLING", serviceTypeId: svc, unit: "PER_CLUSTER", amount: "9500", currency: "USD", effectiveFrom: "2026-01-01" }));
    await verifyRateVersion(md, card.versions[0].id, "VERIFIED");
    const rate = await resolveRate({ rateType: "CUSTOMER_BILLING", serviceTypeId: svc, customerId: cust.id, onDate: new Date("2026-10-01") });
    expect(rate).toMatchObject({ amount: "9500.00", currency: "USD", verified: true });

    // Work order (FX: 1 USD = 150 JMD in the test database)
    const wo = await createWorkOrder(ops, workOrderSchema.parse({ customerId: cust.id, projectId: proj.id, siteId: site.id, serviceTypeId: svc, scope: "Cluster drive test – Kingston", agreedRate: rate!.amount, currency: "USD", rateCardVersionId: rate!.versionId }));
    expect(wo.agreedRateBase?.toFixed(2)).toBe("1425000.00");
    await transition(ops, wo.id, "OPERATIONAL", "AWAITING_APPROVAL");
    await transition(md, wo.id, "OPERATIONAL", "APPROVED");

    // PO and allocation
    const po = await createPurchaseOrder(fin, poSchema.parse({ poNumber: "IM-PO-100", customerId: cust.id, projectId: proj.id, dateReceived: "2026-10-01", currency: "USD", items: [{ description: "Cluster drive test", quantity: "2", unitPrice: "9500" }] }));
    await allocatePurchaseOrder(fin, wo.id, { purchaseOrderId: po.id, poItemId: po.items[0].id, exceptionApprovalId: null });
    expect((await prisma.workOrder.findUniqueOrThrow({ where: { id: wo.id } })).poStatus).toBe("PO_ALLOCATED");

    // Team assignment with double-booking protection
    await assignTeam(ops, wo.id, { teamId: team.id, vehicleId: null, startDate: "2026-10-05", endDate: "2026-10-07", force: false, reason: null });
    const clash = await createWorkOrder(ops, workOrderSchema.parse({ customerId: cust.id, serviceTypeId: svc, scope: "Overlapping job", agreedRate: "9500", currency: "USD" }));
    await transition(ops, clash.id, "OPERATIONAL", "APPROVED");
    await expect(assignTeam(ops, clash.id, { teamId: team.id, vehicleId: null, startDate: "2026-10-06", endDate: "2026-10-06", force: false, reason: null })).rejects.toMatchObject({ code: "ASSIGNMENT_CONFLICT" });

    // Field execution and expenses (JMD)
    await transition(leadCtx, wo.id, "OPERATIONAL", "IN_PROGRESS");
    const e1 = await submitExpense(leadCtx, expenseSchema.parse({ expenseDate: "2026-10-05", category: "FUEL", description: "Fuel – cluster route", amount: "18000", currency: "JMD", projectId: proj.id, workOrderId: wo.id }));
    const e2 = await submitExpense(leadCtx, expenseSchema.parse({ expenseDate: "2026-10-06", category: "ACCOMMODATION", description: "Hotel – 1 night", amount: "22000", currency: "JMD", projectId: proj.id, workOrderId: wo.id }));
    const e3 = await submitExpense(leadCtx, expenseSchema.parse({ expenseDate: "2026-10-07", category: "CONTRACTOR_PAYMENTS", description: "Drive tester fee", amount: "250000", currency: "JMD", projectId: proj.id, workOrderId: wo.id }));
    for (const e of [e1, e2]) await decideExpense(ops, e.id, "APPROVED");
    await decideExpense(md, e3.id, "APPROVED"); // above threshold – management
    await transition(leadCtx, wo.id, "OPERATIONAL", "FIELD_WORK_COMPLETED", { evidence: "Logs uploaded" });
    await transition(leadCtx, wo.id, "OPERATIONAL", "REPORT_SUBMITTED");
    await transition(ops, wo.id, "OPERATIONAL", "QA_REVIEW");

    // Not billable until the customer accepts
    expect((await prisma.workOrder.findUniqueOrThrow({ where: { id: wo.id } })).financialStatus).toBe("NOT_READY");
    await expect(transition(ops, wo.id, "OPERATIONAL", "CLOSED")).rejects.toMatchObject({ code: "INVALID_TRANSITION" });
    await transition(ops, wo.id, "ACCEPTANCE", "PENDING");
    await expect(transition(ops, wo.id, "ACCEPTANCE", "ACCEPTED")).rejects.toMatchObject({ code: "VALIDATION" }); // evidence required
    await transition(ops, wo.id, "ACCEPTANCE", "ACCEPTED", { evidence: "Acceptance email IM-ACC-55" });
    expect((await prisma.workOrder.findUniqueOrThrow({ where: { id: wo.id } })).financialStatus).toBe("READY_FOR_INVOICING");

    // Profitability before invoicing counts the completed-unbilled work at the agreed rate
    let row = (await profitability("project")).find((r) => r.key === proj.id)!;
    expect(row).toMatchObject({ invoicedRevenue: "0.00", unbilledRevenue: "1425000.00", directCost: "290000.00", grossProfit: "1135000.00" });

    // Invoice (GCT 15%) and payment
    const inv = await createInvoice(fin, invoiceSchema.parse({ customerId: cust.id, projectId: proj.id, invoiceDate: "2026-10-10", currency: "USD", lines: [{ workOrderId: wo.id, description: "Cluster drive test – Kingston", quantity: "1", unitPrice: "9500" }] }));
    await issueInvoice(fin, inv.id);
    const issued = await prisma.invoice.findUniqueOrThrow({ where: { id: inv.id } });
    expect([issued.subtotal.toFixed(2), issued.taxAmount.toFixed(2), issued.total.toFixed(2), issued.totalBase.toFixed(2)]).toEqual(["9500.00", "1425.00", "10925.00", "1638750.00"]);
    expect(issued.purchaseOrderId).toBe(po.id); // PO detected from the allocation
    expect((await getPurchaseOrder(fin, po.id)).balances).toMatchObject({ invoiced: "9500.00", remaining: "9500.00" });

    const pay = await recordPayment(fin, paymentSchema.parse({ customerId: cust.id, reference: "WIRE-8812", paymentDate: "2026-11-02", amount: "10925", currency: "USD", allocations: [{ invoiceId: inv.id, amount: "10925" }] }));
    await verifyPayment(md, pay.id, "VERIFIED");
    const paid = await getWorkOrder(fin, wo.id);
    expect(paid.financialStatus).toBe("PAID");
    expect(paid.display.key).toBe("PAID");
    expect((await prisma.invoice.findUniqueOrThrow({ where: { id: inv.id } })).status).toBe("PAID");

    // Final profitability: invoiced revenue excludes GCT; cost = approved expenses
    row = (await profitability("project")).find((r) => r.key === proj.id)!;
    expect(row).toMatchObject({ invoicedRevenue: "1425000.00", unbilledRevenue: "0.00", revenue: "1425000.00", directCost: "290000.00", grossProfit: "1135000.00", marginPct: 79.6, received: "1638750.00" });
    const pp = (await projectProfitability([proj.id]))[0] as unknown as Record<string, unknown>;
    expect(pp).toBeTruthy();

    // The executive dashboard reads the same database
    const dash = await executiveDashboard(md, { month: "2026-10" } as never);
    expect(dash.finance).toBeTruthy();
  });
});
