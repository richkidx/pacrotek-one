import { pageCtx } from "@/server/page";
import { runReport } from "@/server/services/reports";
import { PageHeader } from "@/components/layout/shell";
import { DataTable } from "@/components/data-table";
import { plain } from "@/components/format";

export const metadata = { title: "PO exceptions" };
export default async function Page() {
  const ctx = await pageCtx("po.read");
  const r = await runReport({ ...ctx, permissions: new Set([...ctx.permissions, "reports.read"]) }, "po-exceptions");
  return (
    <>
      <PageHeader title="Purchase order exceptions" crumbs={[{ label: "Purchase orders", href: "/purchase-orders" }, { label: "Exceptions" }]} description="Automatically detected: completed jobs without a PO, PO rates that differ from agreed rates, underfunded POs, expiring POs with balance, completed-but-uninvoiced PO items and possible duplicates." />
      <DataTable exportName="po-exceptions" rows={plain(r.rows as Record<string, unknown>[])} columns={[{ key: "type", label: "Exception", type: "text" }, { key: "reference", label: "Reference", link: "{href}" }, { key: "customer", label: "Customer" }, { key: "detail", label: "Detail" }]}
        filters={[{ key: "type", label: "Type", options: [...new Set((r.rows as Array<{ type: string }>).map((x) => x.type))].map((t) => [t, t]) }]} emptyText="No exceptions – all clear." />
    </>
  );
}
