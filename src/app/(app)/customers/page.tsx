import Link from "next/link";
import { pageCtx } from "@/server/page";
import { listCustomers } from "@/server/services/customers";
import { PageHeader } from "@/components/layout/shell";
import { DataTable } from "@/components/data-table";
import { Button } from "@/components/ui";
import { plain } from "@/components/format";
import { can } from "@/server/auth/context";

export const metadata = { title: "Customers" };
export default async function Page() {
  const ctx = await pageCtx("customers.read");
  const rows = await listCustomers(ctx);
  return (
    <>
      <PageHeader title="Customers" description="Network operators, vendors and tower companies." crumbs={[{ label: "Customers" }]}
        actions={can(ctx, "customers.write") && <Button asChild><Link href="/customers/new">New customer</Link></Button>} />
      <DataTable exportName="customers" rows={plain(rows.map((c) => ({ ...c, activeProjects: c._count.projects, workOrders: c._count.workOrders })))} columns={[
        { key: "code", label: "ID", link: "/customers/{id}" }, { key: "name", label: "Company", link: "/customers/{id}" },
        { key: "preferredCurrency", label: "Currency" }, { key: "paymentTermsDays", label: "Terms (days)", type: "number" },
        { key: "activeProjects", label: "Active projects", type: "number" }, { key: "workOrders", label: "Work orders", type: "number", hideBelow: "md" },
        ...(can(ctx, "finance.view") ? [{ key: "outstandingBase", label: "Outstanding (JMD)", type: "money" as const, currency: "JMD" }] : []),
        { key: "status", label: "Status", type: "badge" },
      ]} />
    </>
  );
}
