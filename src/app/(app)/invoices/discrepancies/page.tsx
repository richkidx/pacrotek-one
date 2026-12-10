import { pageCtx } from "@/server/page";
import { rateDiscrepancies } from "@/server/services/invoices";
import { PageHeader } from "@/components/layout/shell";
import { DataTable } from "@/components/data-table";
import { plain } from "@/components/format";

export const metadata = { title: "Rate discrepancies" };
export default async function Page() {
  const ctx = await pageCtx("invoices.read");
  const rows = await rateDiscrepancies(ctx);
  return (
    <>
      <PageHeader title="Invoice rate discrepancies" crumbs={[{ label: "Invoices", href: "/invoices" }, { label: "Rate discrepancies" }]} description="Issued invoice lines whose amount differs from the work order's agreed rate. Open an invoice to propose an adjustment – adjustments require management approval and are never issued automatically." />
      <DataTable exportName="rate-discrepancies" rows={plain(rows.map((r) => ({ ...r, adjustment: r.adjustmentStatus ?? "NOT_PROPOSED" })))} emptyText="No discrepancies – all issued lines match agreed rates."
        columns={[{ key: "invoiceNumber", label: "Invoice", link: "/invoices/{invoiceId}" }, { key: "workOrderNumber", label: "Work order", link: "/work-orders/{workOrderId}" }, { key: "customer", label: "Customer" },
          { key: "invoiced", label: "Invoiced", type: "money", currencyKey: "currency" }, { key: "agreed", label: "Agreed", type: "money", currencyKey: "currency" }, { key: "difference", label: "Difference", type: "money", currencyKey: "currency" }, { key: "adjustment", label: "Adjustment", type: "badge" }]} />
    </>
  );
}
