import Link from "next/link";
import { pageCtx } from "@/server/page";
import { listWorkOrders } from "@/server/services/workorders";
import { PageHeader } from "@/components/layout/shell";
import { DataTable } from "@/components/data-table";
import { Button } from "@/components/ui";
import { plain } from "@/components/format";
import { can } from "@/server/auth/context";
import { cn, titleCase } from "@/lib/utils";
import { PARISHES } from "@/lib/constants";

export const metadata = { title: "Work orders" };
const VIEWS: Array<[string, string]> = [["", "All"], ["active", "Active"], ["awaiting_po", "Awaiting PO"], ["unbilled", "Completed – unbilled"], ["no_po", "Completed without PO"]];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const ctx = await pageCtx("workorders.read_all", "workorders.read_own", "portal.view");
  const sp = await searchParams;
  const rows = await listWorkOrders(ctx, sp);
  const rates = can(ctx, "rates.view");
  const mine = !can(ctx, "workorders.read_all");
  return (
    <>
      <PageHeader title={mine ? "My work orders" : "Work orders"} crumbs={[{ label: "Work orders" }]} description={mine ? "Work orders assigned to your team." : "Operational, purchase order, acceptance and financial status are tracked independently."}
        actions={can(ctx, "workorders.write") && <Button asChild><Link href="/work-orders/new">New work order</Link></Button>} />
      {!mine && <div className="mb-3 flex flex-wrap gap-1">{VIEWS.map(([k, l]) => <Link key={k} href={k ? `/work-orders?view=${k}` : "/work-orders"} className={cn("rounded-full border px-3 py-1 text-xs", (sp.view ?? "") === k ? "border-primary bg-primary text-primary-foreground" : "bg-card hover:bg-muted")}>{l}</Link>)}</div>}
      <DataTable exportName="work-orders" rows={plain(rows.map((r) => ({ ...r, customerName: r.customer.name, projectNumber: r.project?.number, siteCode: r.site?.siteCode, service: r.serviceType.name, teamName: r.team?.name })))}
        filters={[
          { key: "operationalStatus", label: "Operational", options: ["REQUESTED", "AWAITING_APPROVAL", "APPROVED", "ASSIGNED", "IN_PROGRESS", "ON_HOLD", "FIELD_WORK_COMPLETED", "REPORT_SUBMITTED", "QA_REVIEW", "CLOSED", "CANCELLED"].map((s) => [s, titleCase(s)]) },
          { key: "financialStatus", label: "Financial", options: ["NOT_READY", "READY_FOR_INVOICING", "INVOICED", "PARTIALLY_PAID", "PAID"].map((s) => [s, titleCase(s)]) },
          { key: "parish", label: "Parish", options: PARISHES.map(([k, v]) => [k, v]) },
        ]}
        columns={[
          { key: "number", label: "WO", link: "/work-orders/{id}" }, { key: "customerName", label: "Customer" }, { key: "siteCode", label: "Site" },
          { key: "service", label: "Service", hideBelow: "lg" }, { key: "teamName", label: "Team", hideBelow: "md" },
          { key: "display.key", label: "Status", type: "badge", labelKey: "display.label" },
          { key: "poStatus", label: "PO", type: "badge", hideBelow: "lg" }, { key: "acceptanceStatus", label: "Acceptance", type: "badge", hideBelow: "lg" },
          { key: "scheduledDate", label: "Scheduled", type: "date", hideBelow: "md" },
          ...(rates ? [{ key: "agreedRate", label: "Agreed rate", type: "money" as const }] : []),
        ]} />
    </>
  );
}
