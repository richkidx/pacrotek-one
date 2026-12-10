import Link from "next/link";
import { pageCtx } from "@/server/page";
import { listPayments } from "@/server/services/payments";
import { PageHeader } from "@/components/layout/shell";
import { DataTable } from "@/components/data-table";
import { Button } from "@/components/ui";
import { plain } from "@/components/format";
import { can } from "@/server/auth/context";

export const metadata = { title: "Payments" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const ctx = await pageCtx("payments.read");
  const rows = await listPayments(ctx, await searchParams);
  return (
    <>
      <PageHeader title="Payments received" crumbs={[{ label: "Payments" }]} description="Customer payments. Each must be verified by someone other than the person who recorded it."
        actions={can(ctx, "payments.write") && <Button asChild><Link href="/payments/new">Record payment</Link></Button>} />
      <DataTable exportName="payments" rows={plain(rows.map((p) => ({ ...p, customerName: p.customer.name, invoicesList: p.allocations.map((a) => a.invoice.number).join(", ") })))}
        filters={[{ key: "status", label: "Status", options: [["PENDING_VERIFICATION", "Pending verification"], ["VERIFIED", "Verified"], ["REJECTED", "Rejected"]] }]}
        columns={[{ key: "reference", label: "Reference", link: "/payments/{id}" }, { key: "customerName", label: "Customer" }, { key: "paymentDate", label: "Date", type: "date" }, { key: "method", label: "Method", type: "badge", hideBelow: "lg" },
          { key: "invoicesList", label: "Applied to", hideBelow: "md" }, { key: "status", label: "Status", type: "badge" }, { key: "amount", label: "Amount", type: "money", currencyKey: "currency" }, { key: "amountBase", label: "JMD", type: "money", hideBelow: "lg" }]} />
    </>
  );
}
