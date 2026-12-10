import { prisma } from "../db";
import type { Ctx } from "../auth/context";
import { assertCan } from "../auth/context";
import { AppError } from "../errors";
import { profitability, projectProfitability } from "./profitability";
import { listInvoices, rateDiscrepancies, AGING_LABEL } from "./invoices";
import { listPurchaseOrders, poExceptions } from "./purchase-orders";
import { listExpenses } from "./expenses";
import { WORK_DONE } from "./workflow";
import { dateOnly, toIsoDate } from "@/lib/dates";
import { D } from "@/lib/money";
import { PARISH_LABEL } from "@/lib/constants";

export type ColType = "text" | "money" | "pct" | "date" | "number";
export interface Column { key: string; label: string; type?: ColType }
export interface Report { key: string; title: string; description: string; columns: Column[]; rows: object[]; note?: string }
export interface ReportFilter { from?: string; to?: string; customerId?: string; projectId?: string; parish?: string; serviceTypeId?: string }

export const REPORTS: Record<string, { title: string; description: string }> = {
  "project-profitability": { title: "Project profitability", description: "Revenue (invoiced + completed-unbilled), direct cost, gross profit and budget use per project." },
  "customer-profitability": { title: "Customer profitability", description: "Revenue, direct cost and gross margin by customer for the period." },
  "service-profitability": { title: "Service profitability", description: "Revenue, direct cost and gross margin by service line." },
  "monthly-revenue": { title: "Monthly revenue", description: "Invoiced revenue, unbilled work, cost and gross profit by month." },
  "unbilled-work": { title: "Unbilled work", description: "Work orders with field work complete that have not been invoiced, with what is blocking billing." },
  "outstanding-po": { title: "Outstanding purchase orders", description: "Open POs with allocated, invoiced and remaining balances." },
  "accounts-receivable": { title: "Accounts receivable aging", description: "Open invoices by aging bucket (Current, 1–30, 31–60, 61–90, 90+ days)." },
  "invoice-discrepancy": { title: "Invoice rate discrepancies", description: "Invoiced work-order amounts that differ from the agreed contractual rate." },
  "po-exceptions": { title: "Purchase order exceptions", description: "Completed jobs without PO, PO rate mismatches, underfunded and possibly duplicate POs." },
  "expenses": { title: "Expense report", description: "Expenses by date, category, project and status (JMD base equivalents)." },
};

const NOTE = "Management report prepared from PACROTEK ONE records. Not an audited financial statement. Amounts in JMD at the rate stored on each transaction.";

export async function runReport(ctx: Ctx, key: string, f: ReportFilter = {}): Promise<Report> {
  assertCan(ctx, "reports.read");
  const meta = REPORTS[key];
  if (!meta) throw new AppError("NOT_FOUND", "Unknown report");
  const pf = { from: f.from ? dateOnly(f.from) : undefined, to: f.to ? dateOnly(f.to) : undefined, customerId: f.customerId || undefined, projectId: f.projectId || undefined };
  const base = { key, title: meta.title, description: meta.description, note: NOTE };
  const profitCols: Column[] = [
    { key: "invoicedRevenue", label: "Invoiced revenue", type: "money" }, { key: "unbilledRevenue", label: "Unbilled", type: "money" },
    { key: "revenue", label: "Total revenue", type: "money" }, { key: "directCost", label: "Direct cost", type: "money" },
    { key: "grossProfit", label: "Gross profit", type: "money" }, { key: "marginPct", label: "Margin %", type: "pct" }, { key: "received", label: "Received", type: "money" },
  ];
  switch (key) {
    case "project-profitability": {
      assertCan(ctx, "finance.view");
      const rows = await projectProfitability();
      const filtered = rows.filter((r) => (!pf.projectId || r.projectId === pf.projectId));
      return { ...base, columns: [{ key: "number", label: "Project" }, { key: "name", label: "Name" }, { key: "customer", label: "Customer" }, { key: "status", label: "Status" }, { key: "contractValueBase", label: "Contract value", type: "money" }, { key: "budgetBase", label: "Budget", type: "money" }, ...profitCols, { key: "budgetUsedPct", label: "Budget used %", type: "pct" }], rows: filtered };
    }
    case "customer-profitability":
    case "service-profitability":
    case "monthly-revenue": {
      assertCan(ctx, "finance.view");
      const g = key === "customer-profitability" ? "customer" : key === "service-profitability" ? "service" : "month";
      const rows = await profitability(g, pf);
      return { ...base, columns: [{ key: "label", label: g === "month" ? "Month" : g === "customer" ? "Customer" : "Service" }, ...profitCols], rows };
    }
    case "unbilled-work": {
      const wos = await prisma.workOrder.findMany({
        where: {
          deletedAt: null, operationalStatus: { in: WORK_DONE }, financialStatus: { in: ["NOT_READY", "READY_FOR_INVOICING"] },
          ...(pf.customerId ? { customerId: pf.customerId } : {}), ...(pf.projectId ? { projectId: pf.projectId } : {}), ...(f.parish ? { parish: f.parish as never } : {}), ...(f.serviceTypeId ? { serviceTypeId: f.serviceTypeId } : {}),
        },
        include: { customer: { select: { name: true } }, project: { select: { number: true } }, site: { select: { siteCode: true } }, serviceType: { select: { name: true } } },
        orderBy: { actualCompletion: "asc" },
      });
      const { billingRequirements } = await import("./workflow");
      return {
        ...base,
        columns: [{ key: "number", label: "Work order" }, { key: "customer", label: "Customer" }, { key: "project", label: "Project" }, { key: "site", label: "Site" }, { key: "parish", label: "Parish" }, { key: "service", label: "Service" }, { key: "completed", label: "Completed", type: "date" }, { key: "currency", label: "Cur." }, { key: "agreedRate", label: "Agreed rate", type: "money" }, { key: "valueBase", label: "Value (JMD)", type: "money" }, { key: "blocking", label: "Blocking billing" }],
        rows: wos.map((w) => ({ id: w.id, href: `/work-orders/${w.id}`, number: w.number, customer: w.customer.name, project: w.project?.number ?? "", site: w.site?.siteCode ?? "", parish: w.parish ? PARISH_LABEL[w.parish] : "", service: w.serviceType.name, completed: toIsoDate(w.actualCompletion), currency: w.currency, agreedRate: w.agreedRate?.toFixed(2) ?? null, valueBase: w.agreedRateBase?.toFixed(2) ?? null, blocking: billingRequirements(w).join("; ") || "Ready — prepare invoice" })),
      };
    }
    case "outstanding-po": {
      const pos = await listPurchaseOrders(ctx, { customerId: pf.customerId, projectId: pf.projectId, view: "outstanding" });
      return { ...base, columns: [{ key: "poNumber", label: "PO" }, { key: "customer", label: "Customer" }, { key: "dateReceived", label: "Received", type: "date" }, { key: "expiryDate", label: "Expires", type: "date" }, { key: "currency", label: "Cur." }, { key: "total", label: "PO value", type: "money" }, { key: "allocated", label: "Allocated", type: "money" }, { key: "invoiced", label: "Invoiced", type: "money" }, { key: "remaining", label: "Remaining", type: "money" }, { key: "utilisationPct", label: "Invoiced %", type: "pct" }],
        rows: pos.map((p) => ({ id: p.id, href: `/purchase-orders/${p.id}`, poNumber: p.poNumber, customer: p.customer.name, dateReceived: toIsoDate(p.dateReceived), expiryDate: toIsoDate(p.expiryDate), currency: p.currency, total: p.totalValue.toFixed(2), ...p.balances })) };
    }
    case "accounts-receivable": {
      assertCan(ctx, "finance.view");
      const inv = await listInvoices(ctx, { view: "outstanding", customerId: pf.customerId, projectId: pf.projectId });
      return { ...base, columns: [{ key: "number", label: "Invoice" }, { key: "customer", label: "Customer" }, { key: "invoiceDate", label: "Date", type: "date" }, { key: "dueDate", label: "Due", type: "date" }, { key: "aging", label: "Aging" }, { key: "currency", label: "Cur." }, { key: "total", label: "Total", type: "money" }, { key: "amountPaid", label: "Paid", type: "money" }, { key: "balance", label: "Balance", type: "money" }, { key: "balanceBase", label: "Balance (JMD)", type: "money" }],
        rows: inv.map((i) => ({ id: i.id, href: `/invoices/${i.id}`, number: i.number, customer: i.customer.name, invoiceDate: toIsoDate(i.invoiceDate), dueDate: toIsoDate(i.dueDate), aging: i.aging ? AGING_LABEL[i.aging] : "", currency: i.currency, total: i.total.toFixed(2), amountPaid: i.amountPaid.toFixed(2), balance: i.balance.toFixed(2), balanceBase: i.balanceBase })) };
    }
    case "invoice-discrepancy": {
      const rows = await rateDiscrepancies(ctx);
      return { ...base, columns: [{ key: "invoiceNumber", label: "Invoice" }, { key: "customer", label: "Customer" }, { key: "workOrderNumber", label: "Work order" }, { key: "currency", label: "Cur." }, { key: "invoiced", label: "Invoiced", type: "money" }, { key: "agreed", label: "Agreed rate", type: "money" }, { key: "difference", label: "Difference", type: "money" }, { key: "adjustmentStatus", label: "Adjustment" }],
        rows: rows.filter((r) => !pf.customerId || true).map((r) => ({ ...r, href: `/invoices/${r.invoiceId}`, adjustmentStatus: r.adjustmentStatus ?? "Not proposed" })) };
    }
    case "po-exceptions": {
      const x = await poExceptions(ctx);
      const rows = [
        ...x.completedNoPo.map((w) => ({ type: "Completed job without (sufficient) PO", reference: w.number, href: `/work-orders/${w.id}`, customer: w.customer.name, detail: `${w.site?.siteCode ?? ""} · PO status ${w.poStatus}` })),
        ...x.rateMismatches.map((r) => ({ type: "PO rate differs from agreed rate", reference: `${r.purchaseOrder.poNumber} / ${r.workOrder.number}`, href: `/work-orders/${r.workOrder.id}`, customer: "", detail: `PO ${r.poUnitPrice} vs agreed ${r.agreedRate} ${r.currency} (diff ${r.difference})` })),
        ...x.underfunded.map((p) => ({ type: "Underfunded PO (allocations exceed value)", reference: p.poNumber, href: `/purchase-orders/${p.id}`, customer: p.customer.name, detail: `Allocated ${p.balances.allocated} of ${p.totalValue.toFixed(2)} ${p.currency}` })),
        ...x.expiringOrExpired.map((p) => ({ type: "PO expiring/expired with balance", reference: p.poNumber, href: `/purchase-orders/${p.id}`, customer: p.customer.name, detail: `Expiry ${toIsoDate(p.expiryDate)} · remaining ${p.balances.remaining} ${p.currency}` })),
        ...x.uninvoicedItems.map((u) => ({ type: "Completed but uninvoiced PO item", reference: `${u.poNumber} / ${u.workOrder.number}`, href: `/work-orders/${u.workOrder.id}`, customer: u.customer, detail: `${u.amount} ${u.currency} · ${u.workOrder.financialStatus}` })),
        ...x.duplicates.map((d) => ({ type: "Possible duplicate PO", reference: `${d.a} ↔ ${d.b}`, href: `/purchase-orders/${d.aId}`, customer: "", detail: d.reason })),
      ];
      return { ...base, columns: [{ key: "type", label: "Exception" }, { key: "reference", label: "Reference" }, { key: "customer", label: "Customer" }, { key: "detail", label: "Detail" }], rows };
    }
    case "expenses": {
      const rows = await listExpenses(ctx, { from: f.from, to: f.to, projectId: pf.projectId });
      return { ...base, columns: [{ key: "number", label: "Expense" }, { key: "expenseDate", label: "Date", type: "date" }, { key: "category", label: "Category" }, { key: "description", label: "Description" }, { key: "submittedBy", label: "Submitted by" }, { key: "project", label: "Project" }, { key: "status", label: "Status" }, { key: "currency", label: "Cur." }, { key: "amount", label: "Amount", type: "money" }, { key: "amountBase", label: "JMD", type: "money" }, { key: "flags", label: "Flags" }],
        rows: rows.map((e) => ({ id: e.id, href: `/expenses/${e.id}`, number: e.number, expenseDate: toIsoDate(e.expenseDate), category: e.category, description: e.description, submittedBy: e.submittedBy.name, project: e.project?.number ?? "", status: e.status, currency: e.currency, amount: e.amount.toFixed(2), amountBase: e.amountBase.toFixed(2), flags: e.flagReason ?? "" })) };
    }
  }
  throw new AppError("NOT_FOUND", "Unknown report");
}

// ───────────── exporters ─────────────

function cell(v: unknown, t?: ColType): string {
  if (v === null || v === undefined) return "";
  if (t === "pct") return `${v}`;
  return String(v);
}

export function toCsv(r: Report): string {
  const esc = (s: string) => (/[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s);
  // Prevent CSV/formula injection when opened in Excel.
  const safe = (s: string) => (/^[=+\-@]/.test(s) && !/^-?\d/.test(s) ? `'${s}` : s);
  const lines = [r.columns.map((c) => esc(c.label)).join(",")];
  for (const row of r.rows as Record<string, unknown>[]) lines.push(r.columns.map((c) => esc(safe(cell(row[c.key], c.type)))).join(","));
  return lines.join("\n") + "\n";
}

export async function toXlsx(r: Report): Promise<Buffer> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "PACROTEK ONE";
  const ws = wb.addWorksheet(r.title.slice(0, 31));
  ws.addRow([r.title]).font = { bold: true, size: 14 };
  ws.addRow([r.note ?? ""]).font = { italic: true, size: 9 };
  ws.addRow([]);
  const header = ws.addRow(r.columns.map((c) => c.label));
  header.font = { bold: true, color: { argb: "FFFFFFFF" } };
  header.eachCell((c) => (c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0B1F3A" } }));
  for (const row of r.rows as Record<string, unknown>[]) {
    ws.addRow(r.columns.map((c) => {
      const v = row[c.key];
      if (v === null || v === undefined) return null;
      if (c.type === "money" || c.type === "number" || c.type === "pct") return Number(v);
      return String(v);
    }));
  }
  r.columns.forEach((c, i) => {
    const col = ws.getColumn(i + 1);
    col.width = Math.max(12, Math.min(40, c.label.length + 4));
    if (c.type === "money") col.numFmt = "#,##0.00";
  });
  return Buffer.from(await wb.xlsx.writeBuffer());
}

export async function toPdf(r: Report, companyName: string): Promise<Buffer> {
  const { PDFDocument, StandardFonts, rgb } = await import("pdf-lib");
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  let mark: Awaited<ReturnType<typeof doc.embedPng>> | null = null;
  try {
    const { readFile } = await import("node:fs/promises");
    const { join } = await import("node:path");
    mark = await doc.embedPng(await readFile(join(process.cwd(), "public/brand/pacrotek-mark.png")));
  } catch { mark = null; } // logo is cosmetic: never fail an export over it
  const W = 842, H = 595, M = 30; // A4 landscape
  const cols = r.columns.slice(0, 11);
  const colW = (W - 2 * M) / cols.length;
  let page = doc.addPage([W, H]);
  let y = H - M;
  const header = () => {
    const tx = mark ? M + 36 : M;
    if (mark) page.drawImage(mark, { x: M, y: y - 30, width: 30, height: 30 });
    page.drawText("PACROTEK ONE", { x: tx, y: y - 14, size: 16, font: bold, color: rgb(0.04, 0.12, 0.23) });
    page.drawText(companyName, { x: tx, y: y - 28, size: 9, font, color: rgb(0.3, 0.3, 0.3) });
    page.drawText(r.title, { x: W - M - bold.widthOfTextAtSize(r.title, 13), y: y - 14, size: 13, font: bold });
    const gen = `Generated ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`;
    page.drawText(gen, { x: W - M - font.widthOfTextAtSize(gen, 8), y: y - 28, size: 8, font });
    y -= 36;
    page.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 1.5, color: rgb(0.341, 0.604, 0.867) }); // brand-blue border line beneath header
    y -= 16;
    cols.forEach((c, i) => page.drawText(fit(c.label, colW, bold, 7), { x: M + i * colW, y, size: 7, font: bold }));
    y -= 12;
  };
  const fit = (s: string, w: number, f: typeof font, size: number) => {
    let t = s;
    while (t.length > 1 && f.widthOfTextAtSize(t, size) > w - 4) t = t.slice(0, -2) + "…";
    return t;
  };
  header();
  for (const row of r.rows as Record<string, unknown>[]) {
    if (y < M + 30) { page = doc.addPage([W, H]); y = H - M; header(); }
    cols.forEach((c, i) => {
      let v = cell(row[c.key], c.type);
      if (c.type === "money" && v) v = D(v).toFixed(2).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
      const txt = fit(v.replace(/[^\x20-\x7E]/g, "-"), colW, font, 7);
      const x = c.type === "money" ? M + (i + 1) * colW - font.widthOfTextAtSize(txt, 7) - 4 : M + i * colW;
      page.drawText(txt, { x, y, size: 7, font });
    });
    y -= 11;
  }
  page.drawText((r.note ?? "").replace(/[^\x20-\x7E]/g, "-"), { x: M, y: M - 10, size: 7, font, color: rgb(0.4, 0.4, 0.4) });
  return Buffer.from(await doc.save());
}
