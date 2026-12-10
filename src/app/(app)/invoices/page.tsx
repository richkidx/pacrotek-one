import Link from "next/link";
import { pageCtx } from "@/server/page";
import { listInvoices, AGING_LABEL, type AgingBucket } from "@/server/services/invoices";
import { PageHeader } from "@/components/layout/shell";
import { DataTable } from "@/components/data-table";
import { Button } from "@/components/ui";
import { plain } from "@/components/format";
import { can } from "@/server/auth/context";
import { cn } from "@/lib/utils";

export const metadata = { title: "Invoices" };
const VIEWS = [["", "All"], ["outstanding", "Outstanding"], ["overdue", "Overdue"]] as const;
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const ctx = await pageCtx("invoices.read", "portal.view");
  const sp = await searchParams;
  const rows = await listInvoices(ctx, sp);
  const title = sp.bucket ? `Invoices aged ${AGING_LABEL[sp.bucket as AgingBucket] ?? ""}` : sp.view === "overdue" ? "Overdue invoices" : sp.view === "outstanding" ? "Outstanding invoices" : "Invoices";
  return (
    <>
      <PageHeader title={title} crumbs={[{ label: "Invoices" }]} description="Invoice tracking with aging. Pushes to the invoicing system run through a mock adapter until Refrens credentials are configured and tested."
        actions={can(ctx, "invoices.read") && <><Button asChild variant="outline"><Link href="/invoices/discrepancies">Rate discrepancies</Link></Button>{can(ctx, "invoices.write") && <Button asChild><Link href="/invoices/new">New invoice</Link></Button>}</>} />
      <div className="mb-3 flex flex-wrap gap-2">
        {VIEWS.map(([v, l]) => <Link key={v} href={v ? `/invoices?view=${v}` : "/invoices"} className={cn("rounded-full border px-3 py-1 text-xs", (sp.view ?? "") === v && !sp.bucket ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>{l}</Link>)}
        {(Object.keys(AGING_LABEL) as AgingBucket[]).map((b) => <Link key={b} href={`/invoices?bucket=${b}`} className={cn("rounded-full border px-3 py-1 text-xs", sp.bucket === b ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>{AGING_LABEL[b]}</Link>)}
      </div>
      <DataTable exportName="invoices" rows={plain(rows.map((i) => ({ ...i, customerName: i.customer.name, projectNumber: i.project?.number, poNumber: i.purchaseOrder?.poNumber, agingLabel: i.aging ? AGING_LABEL[i.aging] : "" })))}
        filters={[{ key: "status", label: "Status", options: [["DRAFT", "Draft"], ["ISSUED", "Issued"], ["PARTIALLY_PAID", "Partially paid"], ["PAID", "Paid"], ["VOID", "Void"]] }, { key: "type", label: "Type", options: [["INVOICE", "Invoice"], ["CREDIT_NOTE", "Credit note"], ["DEBIT_NOTE", "Debit note"], ["RATE_CORRECTION", "Rate correction"]] }]}
        columns={[
          { key: "number", label: "Number", link: "/invoices/{id}" }, { key: "type", label: "Type", type: "badge", hideBelow: "lg" }, { key: "customerName", label: "Customer" }, { key: "poNumber", label: "PO", hideBelow: "md" },
          { key: "invoiceDate", label: "Date", type: "date" }, { key: "dueDate", label: "Due", type: "date", hideBelow: "md" }, { key: "status", label: "Status", type: "badge" }, { key: "agingLabel", label: "Aging", hideBelow: "lg" },
          { key: "total", label: "Total", type: "money", currencyKey: "currency" }, { key: "balance", label: "Balance", type: "money", currencyKey: "currency" },
        ]} />
    </>
  );
}
