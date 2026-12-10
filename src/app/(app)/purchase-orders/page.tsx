import Link from "next/link";
import { pageCtx } from "@/server/page";
import { listPurchaseOrders } from "@/server/services/purchase-orders";
import { PageHeader } from "@/components/layout/shell";
import { DataTable } from "@/components/data-table";
import { Button } from "@/components/ui";
import { plain } from "@/components/format";
import { can } from "@/server/auth/context";

export const metadata = { title: "Purchase orders" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const ctx = await pageCtx("po.read");
  const sp = await searchParams;
  const rows = await listPurchaseOrders(ctx, sp);
  return (
    <>
      <PageHeader title={sp.view === "outstanding" ? "Outstanding purchase orders" : "Purchase orders"} crumbs={[{ label: "Purchase orders" }]} description="Customer POs with allocation, invoicing and remaining balances. Duplicate PO numbers per customer are blocked."
        actions={<><Button asChild variant="outline"><Link href="/purchase-orders/exceptions">PO exceptions</Link></Button>{can(ctx, "po.write") && <Button asChild><Link href="/purchase-orders/new">Record PO</Link></Button>}</>} />
      <DataTable exportName="purchase-orders" rows={plain(rows.map((p) => ({ ...p, customerName: p.customer.name, projectNumber: p.project?.number, ...p.balances })))} columns={[
        { key: "poNumber", label: "PO", link: "/purchase-orders/{id}" }, { key: "customerName", label: "Customer" }, { key: "projectNumber", label: "Project", hideBelow: "md" },
        { key: "dateReceived", label: "Received", type: "date" }, { key: "expiryDate", label: "Expires", type: "date", hideBelow: "lg" }, { key: "status", label: "Status", type: "badge" },
        { key: "totalValue", label: "Value", type: "money" }, { key: "allocated", label: "Allocated", type: "money", hideBelow: "lg" }, { key: "invoiced", label: "Invoiced", type: "money" }, { key: "remaining", label: "Remaining", type: "money" },
      ]} />
    </>
  );
}
