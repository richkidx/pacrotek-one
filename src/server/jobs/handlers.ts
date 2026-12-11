import { prisma } from "../db";
import { invoicingProvider } from "../integrations/refrens";
import { notifyRoles } from "../services/notifications";
import { todayJm, isoDateJm, addDays } from "@/lib/dates";
import { D, sum } from "@/lib/money";
import { WORK_DONE } from "../services/workflow";

export const handlers: Record<string, (payload: Record<string, unknown>) => Promise<unknown>> = {
  /** Push an issued invoice to the external invoicing platform. Idempotent: skips if already linked. */
  async REFRENS_PUSH_INVOICE(payload) {
    const inv = await prisma.invoice.findUniqueOrThrow({ where: { id: String(payload.invoiceId) }, include: { customer: true, items: true } });
    if (inv.externalId) return { skipped: true, externalId: inv.externalId };
    const provider = invoicingProvider();
    const { externalId } = await provider.pushInvoice({
      number: inv.number, customerName: inv.customer.name, currency: inv.currency, total: inv.total.toFixed(2),
      invoiceDate: inv.invoiceDate.toISOString().slice(0, 10), dueDate: inv.dueDate.toISOString().slice(0, 10),
      lines: inv.items.map((i) => ({ description: i.description, quantity: i.quantity.toFixed(2), unitPrice: i.unitPrice.toFixed(2), taxRate: i.taxRate.toString() })),
    });
    await prisma.invoice.update({ where: { id: inv.id }, data: { externalId, externalSystem: provider.mode === "mock" ? "REFRENS_MOCK" : "REFRENS" } });
    return { externalId, mode: provider.mode };
  },

  /** Automation 8: notify finance of overdue invoices (once per invoice per day). */
  async OVERDUE_INVOICE_SCAN() {
    const today = todayJm();
    const overdue = await prisma.invoice.findMany({ where: { status: { in: ["ISSUED", "PARTIALLY_PAID"] }, balance: { gt: 0 }, dueDate: { lt: today } }, include: { customer: true } });
    let n = 0;
    for (const inv of overdue) {
      n += await notifyRoles(["FINANCE_OFFICER"], {
        type: "INVOICE_OVERDUE", title: `${inv.number} overdue – ${inv.customer.name}`, body: `Balance ${inv.currency} ${inv.balance.toFixed(2)}, due ${inv.dueDate.toISOString().slice(0, 10)}`,
        link: `/invoices/${inv.id}`, severity: "HIGH", dedupeKey: `overdue:${inv.id}:${isoDateJm()}`,
      });
    }
    return { overdue: overdue.length, notifications: n };
  },

  /** Automation 12: certifications expiring within 30 days. */
  async CERT_EXPIRY_SCAN() {
    const today = todayJm();
    const certs = await prisma.certification.findMany({ where: { expiryDate: { gte: today, lte: addDays(today, 30) } }, include: { employee: { include: { user: true } } } });
    for (const c of certs) {
      await notifyRoles(["OHS_OFFICER", "HR_OFFICER"], { type: "CERT_EXPIRING", title: `${c.name} for ${c.employee.firstName} ${c.employee.lastName} expires ${c.expiryDate!.toISOString().slice(0, 10)}`, link: `/employees`, severity: "MEDIUM", dedupeKey: `cert:${c.id}` });
      if (c.employee.user) {
        const { notifyUsers } = await import("../services/notifications");
        await notifyUsers([c.employee.user.id], { type: "CERT_EXPIRING", title: `Your ${c.name} certification expires ${c.expiryDate!.toISOString().slice(0, 10)}`, severity: "MEDIUM", dedupeKey: `cert-self:${c.id}` });
      }
    }
    return { expiring: certs.length };
  },

  /** OHS documents whose review / expiry date is within 30 days or has passed (reminder once a week per document). */
  async OHS_REVIEW_SCAN() {
    const today = todayJm();
    const docs = await prisma.ohsDocument.findMany({ where: { status: "ACTIVE", reviewDate: { lte: addDays(today, 30) } }, select: { id: true, number: true, title: true, reviewDate: true, ownerId: true, confidential: true } });
    const week = isoDateJm().slice(0, 8) + String(Math.ceil(Number(isoDateJm().slice(8, 10)) / 7));
    const { notifyUsers } = await import("../services/notifications");
    for (const d of docs) {
      const overdue = d.reviewDate! < today;
      // Titles of confidential documents are not put into notifications.
      const label = d.confidential ? `${d.number} (confidential)` : `${d.number} ${d.title}`;
      const n = { type: "OHS_REVIEW_DUE", title: `${label}: review ${overdue ? "overdue since" : "due"} ${d.reviewDate!.toISOString().slice(0, 10)}`, link: `/ohs/${d.id}`, severity: overdue ? "HIGH" : "MEDIUM", dedupeKey: `ohs-review:${d.id}:${week}` } as const;
      await notifyRoles(["OHS_OFFICER"], n);
      if (d.ownerId && !d.confidential) await notifyUsers([d.ownerId], { ...n, dedupeKey: `ohs-review-owner:${d.id}:${week}` });
    }
    return { due: docs.length };
  },

  /** Automation 11: vehicle service / document renewals due. */
  async FLEET_DUE_SCAN() {
    const soon = addDays(todayJm(), 14);
    const vs = await prisma.vehicle.findMany({ where: { OR: [{ nextServiceDate: { lte: soon } }, { insuranceExpiry: { lte: soon } }, { fitnessExpiry: { lte: soon } }, { registrationExpiry: { lte: soon } }] } });
    for (const v of vs) await notifyRoles(["OPERATIONS_MANAGER"], { type: "FLEET_DUE", title: `Vehicle ${v.registration}: service or document renewal due`, link: `/fleet`, severity: "MEDIUM", dedupeKey: `fleet:${v.id}:${isoDateJm()}` });
    return { vehicles: vs.length };
  },

  /** Automation 14: daily operations summary to management. */
  async DAILY_OPS_SUMMARY() {
    const today = todayJm();
    const [inProgress, completedToday, ready, overdue] = await Promise.all([
      prisma.workOrder.count({ where: { operationalStatus: "IN_PROGRESS", deletedAt: null } }),
      prisma.workOrder.count({ where: { actualCompletion: { gte: today }, deletedAt: null } }),
      prisma.workOrder.findMany({ where: { financialStatus: "READY_FOR_INVOICING", deletedAt: null }, select: { agreedRateBase: true } }),
      prisma.invoice.count({ where: { status: { in: ["ISSUED", "PARTIALLY_PAID"] }, dueDate: { lt: today }, balance: { gt: 0 } } }),
    ]);
    const unbilled = await prisma.workOrder.findMany({ where: { operationalStatus: { in: WORK_DONE }, financialStatus: { in: ["NOT_READY", "READY_FOR_INVOICING"] }, deletedAt: null }, select: { agreedRateBase: true } });
    const body = `In progress: ${inProgress} · Completed today: ${completedToday} · Ready to invoice: ${ready.length} (J$${sum(ready.map((r) => D(r.agreedRateBase))).toFixed(2)}) · Completed-unbilled: J$${sum(unbilled.map((r) => D(r.agreedRateBase))).toFixed(2)} · Overdue invoices: ${overdue}`;
    await notifyRoles(["MANAGING_DIRECTOR", "OPERATIONS_MANAGER"], { type: "DAILY_SUMMARY", title: `Daily operations summary ${isoDateJm()}`, body, link: "/reports", dedupeKey: `daily:${isoDateJm()}` });
    return { body };
  },
};
