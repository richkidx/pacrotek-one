import { describe, it, expect, beforeAll } from "vitest";
import { prisma, resetDb, buildWorld, newWorkOrder, newPo, completeAndAccept, type World } from "../helpers";
import { createInvoice, issueInvoice, voidInvoice, rateDiscrepancies, proposeRateAdjustment, getInvoice } from "@/server/services/invoices";
import { allocatePurchaseOrder } from "@/server/services/workorders";
import { createPurchaseOrder } from "@/server/services/purchase-orders";
import { requestApproval, decideApproval } from "@/server/services/approvals";
import { recordPayment, verifyPayment } from "@/server/services/payments";
import { invoiceSchema, paymentSchema, poSchema } from "@/server/validation";

let w: World;
beforeAll(async () => { await resetDb(); w = await buildWorld(); });

const invoiceFor = (woId: string, unitPrice = "38000", extra: Record<string, unknown> = {}) => invoiceSchema.parse({
  customerId: w.customerId, projectId: w.projectId, invoiceDate: "2026-11-01", currency: "JMD",
  lines: [{ workOrderId: woId, description: "SST work", quantity: "1", unitPrice }], ...extra,
});

describe("duplicate billing prevention", () => {
  it("bills an accepted work order once and blocks a second invoice", async () => {
    const po = await newPo(w, "PO-DUP-1", [[2, "38000"]]);
    const wo = await newWorkOrder(w);
    const ready = await completeAndAccept(w, wo.id, { po });
    expect(ready.financialStatus).toBe("READY_FOR_INVOICING");

    const inv = await createInvoice(w.finance, invoiceFor(wo.id));
    // The draft already reserves the work order …
    await expect(createInvoice(w.finance, invoiceFor(wo.id))).rejects.toMatchObject({ code: "DUPLICATE_BILLING" });
    await issueInvoice(w.finance, inv.id);
    // … and so does the issued invoice.
    await expect(createInvoice(w.finance, invoiceFor(wo.id))).rejects.toMatchObject({ code: "DUPLICATE_BILLING" });
    expect((await prisma.workOrder.findUniqueOrThrow({ where: { id: wo.id } })).financialStatus).toBe("INVOICED");
  });

  it("is also enforced by the database, not only by the service", async () => {
    const alloc = await prisma.invoiceWorkOrderAllocation.findFirstOrThrow({ where: { isPrimaryBilling: true } });
    const other = await prisma.invoice.create({ data: { number: "RAW-1", customerId: w.customerId, invoiceDate: new Date("2026-11-02"), dueDate: new Date("2026-12-02"), currency: "JMD", subtotal: 0, taxAmount: 0, total: 0, balance: 0, exchangeRate: 1, exchangeRateDate: new Date("2026-11-02"), totalBase: 0 } });
    await expect(prisma.invoiceWorkOrderAllocation.create({ data: { invoiceId: other.id, workOrderId: alloc.workOrderId, amount: 1, isPrimaryBilling: true } })).rejects.toThrow();
  });

  it("rejects invoicing work that is not ready (not accepted)", async () => {
    const wo = await newWorkOrder(w);
    await expect(createInvoice(w.finance, invoiceFor(wo.id))).rejects.toMatchObject({ code: "VALIDATION" });
  });

  it("allows re-billing only with a single-use exception approved by someone else", async () => {
    const po = await newPo(w, "PO-EXC-1", [[3, "38000"]]);
    const wo = await newWorkOrder(w);
    await completeAndAccept(w, wo.id, { po });
    const first = await createInvoice(w.finance, invoiceFor(wo.id));
    await issueInvoice(w.finance, first.id);

    const req = await requestApproval(w.finance, { type: "DUPLICATE_BILLING_EXCEPTION", entityType: "work_order", entityId: wo.id, reason: "Customer requested a separate invoice for retention" });
    await expect(createInvoice(w.finance, invoiceFor(wo.id, "38000", { exceptionApprovalIds: { [wo.id]: req.id } }))).rejects.toThrow(); // still pending
    await expect(decideApproval(w.finance, req.id, "APPROVED")).rejects.toMatchObject({ code: expect.stringMatching(/SELF_APPROVAL|FORBIDDEN/) });
    await decideApproval(w.md, req.id, "APPROVED", "OK – one-off");

    const second = await createInvoice(w.finance, invoiceFor(wo.id, "38000", { exceptionApprovalIds: { [wo.id]: req.id } }));
    expect(second.warnings.join(" ")).toMatch(/approved exception/);
    await expect(createInvoice(w.finance, invoiceFor(wo.id, "38000", { exceptionApprovalIds: { [wo.id]: req.id } }))).rejects.toThrow(); // used up
  });

  it("releases a work order for billing when its invoice is voided", async () => {
    const po = await newPo(w, "PO-VOID-1", [[1, "38000"]]);
    const wo = await newWorkOrder(w);
    await completeAndAccept(w, wo.id, { po });
    const inv = await createInvoice(w.finance, invoiceFor(wo.id));
    await issueInvoice(w.finance, inv.id);
    await expect(voidInvoice(w.finance, inv.id, "short")).rejects.toThrow();
    await voidInvoice(w.finance, inv.id, "Issued against the wrong PO number");
    expect((await prisma.workOrder.findUniqueOrThrow({ where: { id: wo.id } })).financialStatus).toBe("READY_FOR_INVOICING");
    await expect(createInvoice(w.finance, invoiceFor(wo.id))).resolves.toBeTruthy();
  });
});

describe("finalized records are protected at the database layer", () => {
  it("blocks changing the amounts of an issued invoice", async () => {
    const issued = await prisma.invoice.findFirstOrThrow({ where: { status: "ISSUED" } });
    await expect(prisma.invoice.update({ where: { id: issued.id }, data: { total: "1.00" } })).rejects.toThrow();
    await expect(prisma.invoiceItem.updateMany({ where: { invoiceId: issued.id }, data: { unitPrice: "1.00" } })).rejects.toThrow();
  });
  it("keeps the audit log append-only", async () => {
    const row = await prisma.auditLog.findFirstOrThrow();
    await expect(prisma.auditLog.update({ where: { id: row.id }, data: { action: "tampered" } })).rejects.toThrow();
    await expect(prisma.auditLog.delete({ where: { id: row.id } })).rejects.toThrow();
  });
});

describe("purchase order controls", () => {
  it("blocks duplicate PO numbers per customer (case-insensitive)", async () => {
    await newPo(w, "DGL-777", [[1, "1000"]]);
    await expect(newPo(w, "dgl-777", [[1, "1000"]])).rejects.toMatchObject({ code: "DUPLICATE_PO" });
  });
  it("blocks allocating more than the PO value unless an exception is approved", async () => {
    const po = await newPo(w, "PO-SMALL", [[1, "38000"]]);
    const a = await newWorkOrder(w), b = await newWorkOrder(w);
    await allocatePurchaseOrder(w.finance, a.id, { purchaseOrderId: po.id, poItemId: null, exceptionApprovalId: null });
    await expect(allocatePurchaseOrder(w.finance, b.id, { purchaseOrderId: po.id, poItemId: null, exceptionApprovalId: null })).rejects.toMatchObject({ code: "PO_OVER_ALLOCATION" });
  });
  it("rejects a PO in another currency than the work order", async () => {
    const po = await createPurchaseOrder(w.finance, poSchema.parse({ poNumber: "PO-USD-1", customerId: w.customerId, dateReceived: "2026-01-05", currency: "USD", items: [{ description: "Drive test kit", quantity: "1", unitPrice: "500" }] }));
    const wo = await newWorkOrder(w);
    await expect(allocatePurchaseOrder(w.finance, wo.id, { purchaseOrderId: po.id, poItemId: null, exceptionApprovalId: null })).rejects.toThrow(/PO is in USD but the work order rate is in JMD/);
  });
});

describe("rate discrepancies", () => {
  it("detects USD 9,000 invoiced vs USD 9,500 agreed and proposes – never issues – a USD 500 adjustment", async () => {
    const po = await newPo(w, "PO-CLUSTER", [[1, "9500"]], "USD");
    const wo = await newWorkOrder(w, { rate: "9500", currency: "USD", service: "CLUSTER_DT", scope: "Cluster drive test" });
    await completeAndAccept(w, wo.id, { po });
    const inv = await createInvoice(w.finance, invoiceSchema.parse({ customerId: w.customerId, invoiceDate: "2026-11-05", currency: "USD", lines: [{ workOrderId: wo.id, description: "Cluster", quantity: "1", unitPrice: "9000" }] }));
    await issueInvoice(w.finance, inv.id);

    const found = (await rateDiscrepancies(w.finance)).find((d) => d.workOrderId === wo.id)!;
    expect(found).toMatchObject({ invoiced: "9000.00", agreed: "9500.00", difference: "500.00", currency: "USD" });

    const req = await proposeRateAdjustment(w.finance, inv.id, wo.id, "Invoiced below the agreed cluster rate");
    const before = await prisma.invoice.count();
    await decideApproval(w.md, req.id, "APPROVED", "Agreed");
    const corrections = await prisma.invoice.findMany({ where: { relatedInvoiceId: inv.id } });
    expect(await prisma.invoice.count()).toBe(before + 1);
    expect(corrections).toHaveLength(1);
    expect(corrections[0].status).toBe("DRAFT"); // a human must still issue it
    expect(corrections[0].subtotal.toFixed(2)).toBe("500.00");
    expect((await getInvoice(w.finance, inv.id)).status).toBe("ISSUED");
  });
});

describe("payments", () => {
  it("only verified payments reduce balances; the recorder cannot verify; overpayment is blocked", async () => {
    const po = await newPo(w, "PO-PAY-1", [[1, "38000"]]);
    const wo = await newWorkOrder(w);
    await completeAndAccept(w, wo.id, { po });
    const { id } = await createInvoice(w.finance, invoiceFor(wo.id));
    await issueInvoice(w.finance, id);
    const inv = await prisma.invoice.findUniqueOrThrow({ where: { id } });
    expect(inv.total.toFixed(2)).toBe("43700.00"); // 38,000 + 15% GCT

    await expect(recordPayment(w.finance, paymentSchema.parse({ customerId: w.customerId, reference: "BANK-OVER", paymentDate: "2026-11-20", amount: "50000", currency: "JMD", allocations: [{ invoiceId: id, amount: "50000" }] }))).rejects.toMatchObject({ code: "OVERPAYMENT" });

    const pay = await recordPayment(w.finance, paymentSchema.parse({ customerId: w.customerId, reference: "BANK-001", paymentDate: "2026-11-20", amount: "20000", currency: "JMD", allocations: [{ invoiceId: id, amount: "20000" }] }));
    expect((await prisma.invoice.findUniqueOrThrow({ where: { id } })).balance.toFixed(2)).toBe("43700.00");
    await expect(verifyPayment(w.finance, pay.id, "VERIFIED")).rejects.toMatchObject({ code: "SELF_APPROVAL" });
    await verifyPayment(w.md, pay.id, "VERIFIED");
    const after = await prisma.invoice.findUniqueOrThrow({ where: { id } });
    expect(after.status).toBe("PARTIALLY_PAID");
    expect(after.balance.toFixed(2)).toBe("23700.00");
    expect((await prisma.workOrder.findUniqueOrThrow({ where: { id: wo.id } })).financialStatus).toBe("PARTIALLY_PAID");
    await expect(recordPayment(w.finance, paymentSchema.parse({ customerId: w.customerId, reference: "BANK-001", paymentDate: "2026-11-21", amount: "1", currency: "JMD" }))).rejects.toThrow(); // duplicate reference
  });
});
