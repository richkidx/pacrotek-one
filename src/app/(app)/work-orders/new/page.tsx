import { pageCtx } from "@/server/page";
import { PageHeader } from "@/components/layout/shell";
import { Card, CardBody } from "@/components/ui";
import { WorkOrderForm } from "@/components/workorder-form";
import { customerOptions, serviceOptions } from "@/server/lookups";
import { prisma } from "@/server/db";
import { can } from "@/server/auth/context";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string>> }) {
  const ctx = await pageCtx("workorders.write");
  const sp = await searchParams;
  const [customers, services, projects, sites] = await Promise.all([
    customerOptions(), serviceOptions(),
    prisma.project.findMany({ where: { deletedAt: null, status: { in: ["PLANNED", "ACTIVE", "ON_HOLD"] } }, select: { id: true, number: true, name: true, customerId: true }, orderBy: { number: "desc" } }),
    prisma.site.findMany({ where: { deletedAt: null }, select: { id: true, siteCode: true, name: true, parish: true, customerId: true }, orderBy: { siteCode: "asc" } }),
  ]);
  return (
    <>
      <PageHeader title="New work order" crumbs={[{ label: "Work orders", href: "/work-orders" }, { label: "New" }]} description="Work orders start as Requested. Rates are suggested from the applicable rate card and must be confirmed." />
      <Card className="max-w-5xl"><CardBody>
        <WorkOrderForm customers={customers} services={services} showRates={can(ctx, "rates.view")}
          projects={projects.map((p) => ({ id: p.id, label: `${p.number} · ${p.name}`, customerId: p.customerId }))}
          sites={sites.map((s) => ({ id: s.id, label: `${s.siteCode} · ${s.name}`, parish: s.parish, customerId: s.customerId }))}
          initial={{ customerId: sp.customerId, projectId: sp.projectId, siteId: sp.siteId }} />
      </CardBody></Card>
    </>
  );
}
