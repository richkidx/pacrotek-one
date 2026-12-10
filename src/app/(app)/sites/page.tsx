import Link from "next/link";
import { pageCtx } from "@/server/page";
import { listSites } from "@/server/services/sites";
import { PageHeader } from "@/components/layout/shell";
import { DataTable } from "@/components/data-table";
import { SiteMap } from "@/components/site-map";
import { Button } from "@/components/ui";
import { plain } from "@/components/format";
import { can } from "@/server/auth/context";
import { PARISHES } from "@/lib/constants";
import { WORK_DONE } from "@/server/services/workflow";
import { prisma } from "@/server/db";
import { customerOptions, projectOptions, serviceOptions } from "@/server/lookups";
import { cn } from "@/lib/utils";

export const metadata = { title: "Site database" };
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const ctx = await pageCtx("sites.read");
  const sp = await searchParams;
  const view = sp.view === "map" ? "map" : "table";
  const sites = await listSites(ctx, { parish: sp.parish, customerId: sp.customerId });
  const tabs = [["table", "Table"], ["map", "Map"]];
  const header = (
    <PageHeader title="Site database" description={`${sites.length} telecommunications sites across Jamaica's 14 parishes.`} crumbs={[{ label: "Sites" }]}
      actions={<>
        <div className="flex rounded-md border bg-card p-0.5">{tabs.map(([k, l]) => <Link key={k} href={`/sites?view=${k}`} className={cn("rounded px-3 py-1 text-xs", view === k ? "bg-primary text-primary-foreground" : "text-muted-foreground")}>{l}</Link>)}</div>
        {can(ctx, "sites.write") && <><Button asChild variant="outline"><Link href="/sites/import">Bulk import</Link></Button><Button asChild><Link href="/sites/new">New site</Link></Button></>}
      </>} />
  );
  if (view === "map") {
    const links = await prisma.projectSite.findMany({ select: { siteId: true, projectId: true } });
    const [customers, projects, services] = await Promise.all([customerOptions(), projectOptions(), serviceOptions()]);
    const mapSites = sites.filter((s) => s.latitude && s.longitude).map((s) => ({
      id: s.id, siteCode: s.siteCode, name: s.name, lat: Number(s.latitude), lng: Number(s.longitude), customerId: s.customerId, customer: s.customer?.name ?? "—", parish: s.parish,
      projectIds: links.filter((l) => l.siteId === s.id).map((l) => l.projectId), serviceIds: [...new Set(s.workOrders.map((w) => w.serviceTypeId))],
      completion: (s.workOrders.length === 0 ? "none" : s.workOrders.some((w) => !WORK_DONE.includes(w.operationalStatus) && w.operationalStatus !== "CANCELLED") ? "active" : "completed") as "none" | "active" | "completed",
    }));
    return <>{header}<SiteMap sites={mapSites} customers={customers} projects={projects} services={services} /></>;
  }
  return (
    <>
      {header}
      <DataTable exportName="sites" rows={plain(sites.map((s) => ({ ...s, customerName: s.customer?.name, wos: s.workOrders.length, tech: s.technologies.join(", ") })))}
        filters={[{ key: "parish", label: "Parish", options: PARISHES.map(([k, v]) => [k, v]) }]}
        columns={[
          { key: "siteCode", label: "Site ID", link: "/sites/{id}" }, { key: "name", label: "Name", link: "/sites/{id}" }, { key: "customerName", label: "Operator" },
          { key: "parish", label: "Parish", type: "badge" }, { key: "siteType", label: "Type", hideBelow: "md" }, { key: "towerType", label: "Tower", hideBelow: "lg" },
          { key: "tech", label: "Technology", hideBelow: "lg" }, { key: "wos", label: "Work orders", type: "number" },
        ]} />
    </>
  );
}
